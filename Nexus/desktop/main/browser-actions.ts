import { session, shell, webContents, type BrowserWindow, type WebContents } from 'electron'
import {
  agentPartition,
  browserTask,
  type BrowserAction,
  type BrowserResult
} from '../../protocol/browser'
import { safePage } from '../../protocol/preview'
import type { Command } from '../../protocol'
import { z } from 'zod'

// Serialized into an isolated world. Only fixed operations and plain data cross this boundary.
function interact(action: BrowserAction): BrowserResult {
  const fail = (text: string) => ({ success: false, text })
  if (location.href !== action.url) {
    return fail('页面已变化，请重新核对网址')
  }
  const visible = (el: HTMLElement) =>
    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
    el.getClientRects().length > 0
  if (action.action === 'read') {
    const lines: string[] = []
    let size = 0
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node && size < 5000; node = walker.nextNode()) {
      const el = node.parentElement
      const text = node.textContent?.trim()
      if (
        !el ||
        !text ||
        el.closest('script,style,textarea,select,input,[contenteditable],[aria-hidden="true"]') ||
        !visible(el)
      ) {
        continue
      }
      lines.push(text.slice(0, 5000 - size))
      size += text.length + 1
    }
    return { success: true, text: JSON.stringify({ untrustedPageText: lines.join('\n') }) }
  }
  const filling = action.action === 'fill'
  const selector = filling ? 'input,textarea' : 'a[href],button,[role="button"],[role="link"]'
  const elements = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (!visible(el) || el.matches(':disabled,[aria-disabled="true"]')) {
      return false
    }
    const labels = [el.getAttribute('aria-label'), el.getAttribute('title')]
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      labels.push(el.placeholder, ...Array.from(el.labels ?? [], (l) => l.innerText))
    } else {
      labels.push(el.innerText)
    }
    return labels.some((t) => t?.trim() === action.target)
  })
  if (elements.length !== 1) {
    return fail(elements.length ? '同名元素不止一个，未执行' : '未找到匹配的可见元素')
  }
  const el = elements[0]
  if (action.action === 'click') {
    if (
      el instanceof HTMLAnchorElement &&
      (!/^https?:$/.test(el.protocol) || el.hasAttribute('download') || el.target === '_blank')
    ) {
      return fail('此链接不支持在当前页打开')
    }
    el.click()
    return { success: true, text: '已点击指定元素，未核对后续页面状态' }
  }
  if (
    filling &&
    action.value &&
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
  ) {
    if (
      el.readOnly ||
      !['text', 'search', 'textarea'].includes(el.type) ||
      /password|passcode|one-time|credit|cc-|token|secret|cvc|密码|验证码|银行卡/i.test(
        [el.autocomplete, el.name, el.id, el.placeholder, action.target].join(' ')
      )
    ) {
      return fail('只允许填写普通文本框')
    }
    el.value = action.value
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return { success: true, text: '已填写指定文本框，未按回车' }
  }
  return fail('不支持的页面操作')
}

async function navigate(guest: WebContents, address: string): Promise<BrowserResult> {
  let status: number | undefined
  const committed = (_event: Electron.Event, _url: string, code: number) => {
    status = code
  }
  // A usable document can finish long before its ads or media load.
  const ready = Promise.withResolvers<void>()
  const onReady = () => {
    if (status !== undefined) {
      ready.resolve()
    }
  }
  guest.on('did-navigate', committed)
  guest.on('dom-ready', onReady)
  try {
    await Promise.race([guest.loadURL(address), ready.promise])
    const actual = guest.getURL()
    if (!safePage(actual) || (status !== undefined && status < 0)) {
      return { success: false, text: '网页加载未确认' }
    }
    if (status && status >= 400) {
      return { success: false, text: `网页返回 HTTP ${status}` }
    }
    const url = new URL(actual)
    const page = actual === address ? actual : `${url.origin}${url.pathname}`
    return { success: true, text: `网页已加载 · ${page}` }
  } finally {
    guest.removeListener('did-navigate', committed)
    guest.removeListener('dom-ready', onReady)
  }
}

async function operate(guest: WebContents, action: BrowserAction): Promise<BrowserResult> {
  if (action.action !== 'open' && guest.getURL() !== action.url) {
    return { success: false, text: '当前页面与授权网址不一致，请核对网址' }
  }
  if (action.action === 'open' || action.action === 'reload') {
    return navigate(guest, action.url)
  }
  const source = `(${interact.toString()})(${JSON.stringify(action)})`
  return guest.executeJavaScriptInIsolatedWorld(9991, [{ code: source }])
}

export function desktopBrowser(
  win: BrowserWindow,
  request: (name: unknown, command: Command) => Promise<unknown>,
  backgroundLaunch: boolean
) {
  return async (name: unknown, raw: unknown, guestId?: unknown) => {
    if (name !== '') {
      throw new Error('请在执行主机上操作浏览器')
    }
    const id = z.uuid().parse(raw)
    const job = browserTask.parse(await request('', { method: 'browserJob', id }))
    if (job.id !== id) {
      throw new Error('浏览器任务已变化')
    }
    let result: BrowserResult
    try {
      if (job.action.action === 'external') {
        const options = process.platform === 'darwin' ? { activate: !backgroundLaunch } : undefined
        await shell.openExternal(job.action.url, options)
        result = {
          success: true,
          text: '已向系统默认浏览器发送打开请求，无法确认窗口是否已显示或页面是否已加载'
        }
      } else {
        const guest = webContents.fromId(z.int().positive().parse(guestId))
        if (
          !guest ||
          guest.getType() !== 'webview' ||
          guest.hostWebContents !== win.webContents ||
          guest.session !== session.fromPartition(agentPartition(job.sessionId))
        ) {
          throw new Error('无效页面')
        }
        const timer = setTimeout(() => {
          if (!guest.isDestroyed()) {
            guest.stop()
          }
        }, 20000)
        try {
          result = await operate(guest, job.action)
        } finally {
          clearTimeout(timer)
        }
      }
    } catch {
      result = {
        success: false,
        text:
          job.action.action === 'external'
            ? '系统浏览器未接受打开请求'
            : '页面不可用、加载失败或操作中断，请核对页面状态'
      }
    }
    await request('', {
      method: 'browserJob',
      id,
      result: { ...result, text: result.text.slice(0, 8192) }
    })
  }
}

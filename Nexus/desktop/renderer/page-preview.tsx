import { useRef, useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, RotateCw, Smartphone, Monitor, Globe, X } from 'lucide-react'
import { agentPartition } from '../../protocol/browser'
import type { Session } from '../../protocol'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { previewPartition, safePage } from '../../protocol/preview'
import { isHttpDefaultLocalHostname } from '../../core/shared/browser/navigation/http-default-local-host'
import { InsertDraft } from './tool-draft'
import { IconButton } from './workbench-controls'

function address(text: string) {
  const value = text.trim()
  if (!value || /\s/.test(value)) {
    return
  }
  if (safePage(value)) {
    return new URL(value).href
  }
  try {
    const url = new URL(`https://${value}`)
    if (!safePage(url.href) || value.includes('://')) {
      return
    }
    if (['localhost', '[::1]'].includes(url.hostname) || isHttpDefaultLocalHostname(url.hostname)) {
      return new URL(`http://${value}`).href
    }
    return url.href
  } catch {
    return undefined
  }
}
export function PagePreview({
  storageKey,
  agent,
  job,
  visible,
  local
}: {
  storageKey: string
  agent?: string
  job?: Session['browserJob']
  visible: boolean
  local: boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  const guest = useRef<Electron.WebviewTag | null>(null)
  const [url, set] = useState(() => (agent ? '' : (sessionStorage.getItem(storageKey) ?? '')))
  const [phone, toggle] = useState(false)
  const [loading, busy] = useState(false)
  const [error, fail] = useState('')
  const [loaded, visit] = useState(() =>
    agent ? 'about:blank' : address(sessionStorage.getItem(storageKey) ?? '')
  )
  const [guestId, setGuestId] = useState<number>()
  const started = useRef<string | undefined>(undefined)
  const [history, refresh] = useState({ back: false, forward: false })
  useEffect(() => {
    const host = root.current
    if (!host || !loaded) {
      return
    }
    const view = document.createElement('webview')
    view.partition = agent ? agentPartition(agent) : previewPartition
    view.className = 'flex h-full w-full'
    guest.current = view
    function navigated() {
      const current = view.getURL()
      if (safePage(current)) {
        set(current)
        if (!agent) {
          sessionStorage.setItem(storageKey, current)
        }
      }
      refresh({ back: view.canGoBack(), forward: view.canGoForward() })
    }
    const start = () => busy(true)
    const stop = () => busy(false)
    function finish() {
      fail('')
      navigated()
    }
    function failed(e: Electron.DidFailLoadEvent) {
      if (e.isMainFrame && e.errorCode !== -3) {
        fail(`无法访问页面 · ${e.errorDescription}`)
        busy(false)
      }
    }
    function ready() {
      if (agent) {
        setGuestId(view.getWebContentsId())
      }
    }
    view.addEventListener('dom-ready', ready)
    view.addEventListener('did-start-loading', start)
    view.addEventListener('did-stop-loading', stop)
    view.addEventListener('did-navigate', navigated)
    view.addEventListener('did-navigate-in-page', navigated)
    view.addEventListener('did-finish-load', finish)
    view.addEventListener('did-fail-load', failed)
    view.src = loaded
    host.replaceChildren(view)
    return () => {
      guest.current = null
      view.removeEventListener('dom-ready', ready)
      view.removeEventListener('did-start-loading', start)
      view.removeEventListener('did-stop-loading', stop)
      view.removeEventListener('did-navigate', navigated)
      view.removeEventListener('did-navigate-in-page', navigated)
      view.removeEventListener('did-finish-load', finish)
      view.removeEventListener('did-fail-load', failed)
      view.remove()
    }
  }, [loaded, storageKey, agent])
  useEffect(() => {
    if (!visible || !job || job.external || !guestId || job.id === started.current) {
      return
    }
    started.current = job.id
    void window.nexus
      .runBrowser(job.id, guestId)
      .catch(() => fail('浏览器请求已失效，请检查会话记录'))
  }, [job, guestId, visible])
  function go() {
    const next = address(url)
    if (!next) {
      fail('请输入 HTTP 或 HTTPS 地址，例如 localhost:3000')
      return
    }
    set(next)
    fail('')
    if (guest.current) {
      void guest.current.loadURL(next).catch(() => fail('页面加载失败，请检查地址和服务状态'))
    } else {
      visit(next)
    }
  }
  return (
    <section aria-label="页面预览" className={visible ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          go()
        }}
        className="flex items-center gap-1 px-2 py-1"
      >
        <Button
          size="icon-sm"
          type="button"
          variant="ghost"
          aria-label="后退"
          disabled={!history.back}
          onClick={() => guest.current?.goBack()}
        >
          <ArrowLeft />
        </Button>
        <Button
          size="icon-sm"
          type="button"
          variant="ghost"
          aria-label="前进"
          disabled={!history.forward}
          onClick={() => guest.current?.goForward()}
        >
          <ArrowRight />
        </Button>
        <Button
          size="icon-sm"
          type="button"
          variant="ghost"
          disabled={!loaded}
          aria-label={loading ? '停止加载' : '刷新页面'}
          onClick={() => (loading ? guest.current?.stop() : guest.current?.reload())}
        >
          {loading ? <X /> : <RotateCw />}
        </Button>
        {agent && (
          <span className="rounded bg-muted px-1.5 text-2xs text-muted-foreground">Agent</span>
        )}
        <Input
          aria-label="页面地址"
          placeholder="输入网址或 localhost:3000"
          className="h-7 min-w-0 flex-1 text-xs"
          value={url}
          onChange={(e) => set(e.target.value)}
          onFocus={(e) => e.target.select()}
        />
        <Button size="icon-sm" variant="ghost" type="submit" aria-label="访问页面">
          <ArrowRight />
        </Button>
        {loaded && (
          <InsertDraft
            label="将页面链接插入草稿"
            read={() => {
              const source = guest.current?.getURL()
              if (!source || !safePage(source)) {
                return ''
              }
              const page = new URL(source)
              page.search = ''
              page.hash = ''
              return page.href
            }}
          />
        )}
        <IconButton label={phone ? '桌面宽度' : '手机宽度'} onClick={() => toggle(!phone)}>
          {phone ? <Monitor /> : <Smartphone />}
        </IconButton>
      </form>
      {error && (
        <p role="alert" className="px-3 py-1 text-xs text-destructive">
          {error}
        </p>
      )}
      {!loaded && (
        <div className="m-auto flex flex-col items-center gap-3 text-xs text-muted-foreground">
          <Globe />
          {local ? '输入地址，在右栏预览页面' : '在本机浏览，请使用本机可访问的地址'}
        </div>
      )}
      <div
        ref={root}
        className={
          loaded ? `mx-auto min-h-0 w-full flex-1 ${phone ? 'max-w-[390px]' : ''}` : 'hidden'
        }
      />
    </section>
  )
}

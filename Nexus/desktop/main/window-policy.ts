import { isolatePreview } from './preview-policy'
import { safePage } from '../../protocol/preview'
import { shell, screen, type BrowserWindow } from 'electron'

const trafficLightPosition = { x: 16, y: 17 }

export const windowFrame = {
  title: 'Nexus',
  width: 1320,
  height: 860,
  minWidth: 820,
  minHeight: 560,
  ...(process.platform === 'darwin'
    ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition }
    : {})
}

function installTrafficLights(win: BrowserWindow) {
  let visible = false
  let timer: ReturnType<typeof setInterval> | undefined
  function display(next: boolean, force = false) {
    if (!force && next === visible) {
      return
    }
    visible = next
    win.setWindowButtonVisibility(next)
    if (next) {
      // AppKit resets the native inset when the buttons reappear.
      win.setWindowButtonPosition(trafficLightPosition)
    }
    win.webContents.send('nexus:traffic', next)
  }
  function update() {
    if (win.isDestroyed() || win.isFullScreen()) {
      return
    }
    const bounds = win.getContentBounds()
    const cursor = screen.getCursorScreenPoint()
    const y = cursor.y - bounds.y
    // Native buttons and draggable regions don't reliably deliver renderer mouse events.
    display(
      cursor.x >= bounds.x &&
        cursor.x < bounds.x + bounds.width &&
        y >= 0 &&
        y < (visible ? 48 : 12)
    )
  }
  function stop() {
    clearInterval(timer)
    timer = undefined
  }
  function start() {
    if (!timer && win.isVisible() && !win.isMinimized() && !win.isFullScreen()) {
      timer = setInterval(update, 40)
      update()
    }
  }
  win.setWindowButtonVisibility(false)
  win.webContents.on('did-finish-load', () => {
    display(false, true)
    start()
  })
  win.on('show', start)
  win.on('restore', start)
  win.on('hide', stop)
  win.on('minimize', stop)
  win.on('closed', stop)
  win.on('enter-full-screen', () => {
    stop()
    win.webContents.send('nexus:traffic', false)
    win.setWindowButtonVisibility(true)
  })
  win.on('leave-full-screen', () => {
    display(false, true)
    start()
  })
}

export function configureWindow(win: BrowserWindow) {
  isolatePreview(win)
  if (process.platform === 'darwin') {
    installTrafficLights(win)
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, respond) =>
    respond(false)
  )
}

export async function openReplyLink(address: unknown) {
  if (typeof address !== 'string' || !safePage(address)) {
    throw new Error('仅支持不含登录凭据的 HTTP 和 HTTPS 网页')
  }
  await shell.openExternal(new URL(address).href)
}

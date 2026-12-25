import { session, type BrowserWindow } from 'electron'
import { previewPartition, safePage } from '../../protocol/preview'
export function isolatePreview(win: BrowserWindow) {
  const profile = session.fromPartition(previewPartition)
  profile.setPermissionRequestHandler((_wc, _permission, reply) => reply(false))
  profile.setPermissionCheckHandler(() => false)
  profile.on('will-download', (e) => e.preventDefault())
  profile.webRequest.onBeforeRequest((details, reply) => {
    const main = details.resourceType === 'mainFrame'
    reply({
      cancel: main ? !safePage(details.url) : !/^(https?|wss?|data|blob|about):/i.test(details.url)
    })
  })
  win.webContents.on('will-attach-webview', (event, prefs, params) => {
    if (params.partition !== previewPartition || !safePage(params.src)) {
      event.preventDefault()
      return
    }
    delete prefs.preload
    Object.assign(prefs, {
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false
    })
  })
  win.webContents.on('did-attach-webview', (_event, guest) => {
    guest.setWindowOpenHandler(() => ({ action: 'deny' }))
    guest.on('will-navigate', (event, url) => {
      if (!safePage(url)) {
        event.preventDefault()
      }
    })
    guest.on('will-redirect', (event, url) => {
      if (!safePage(url)) {
        event.preventDefault()
      }
    })
  })
}

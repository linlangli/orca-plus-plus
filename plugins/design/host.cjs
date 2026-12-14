const { app, BrowserWindow, protocol, ipcMain, session } = require('electron')
const { join } = require('node:path')
const { readFile, writeFile } = require('node:fs/promises')
const { root, profile } = JSON.parse(process.env.ORCA_DESIGN_PROBE)
const { scheme, csp, types } = require(join(root, 'guest.json'))
app.setPath('userData', profile)
app.dock?.hide()
protocol.registerSchemesAsPrivileged([scheme])
app.whenReady().then(async () => {
  const handlers = new Map()
  const { pathToFileURL } = require('node:url')
  const worker = await import(pathToFileURL(join(root, 'dist', 'worker.mjs')).href)
  worker.default({ panels: { handle: (name, handler) => handlers.set(name, handler) } })
  const key = '0123456789abcdef'
  const store = session.fromPartition(`design-${key}`)
  store.protocol.handle(scheme.scheme, async (request) => {
    const { pathname, hostname } = new URL(request.url)
    if (hostname !== key || !Object.hasOwn(types, pathname)) {
      return new Response(null, { status: 404 })
    }
    return new Response(
      await readFile(
        pathname === '/index.html' ? join(root, 'shell.html') : join(root, 'dist', pathname)
      ),
      { headers: { 'Content-Type': types[pathname], 'Content-Security-Policy': csp } }
    )
  })
  store.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, reply) =>
    reply({ cancel: true })
  )
  const win = new BrowserWindow({
    show: false,
    focusable: false,
    width: 960,
    height: 640,
    useContentSize: true,
    webPreferences: {
      session: store,
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      backgroundThrottling: false
    }
  })
  const file = join(profile, 'sample.orcadesign')
  const bytes = await readFile(file).catch((error) => {
    if (error.code !== 'ENOENT') {
      throw error
    }
    return Buffer.alloc(0)
  })
  function send(message) {
    win.webContents.send('design-probe', { orca: 1, ...message })
  }
  ipcMain.on('design-probe', async (event, m) => {
    if (event.sender !== win.webContents) {
      return
    }
    if (m.event === 'ready') {
      send({
        kind: 'evt',
        event: 'hello',
        payload: {
          locale: 'zh',
          theme: {
            colorScheme: 'light',
            tokens:
              '--orca-background:white;--orca-foreground:#202020;--orca-muted-foreground:#595959;--orca-border:#ddd;--orca-muted:#eee;--orca-accent:#e7efff;--orca-accent-foreground:#2345aa;'
          }
        }
      })
      send({
        kind: 'evt',
        event: 'editor.document',
        payload: { version: 1, content: { kind: 'bytes', bytes: Uint8Array.from(bytes).buffer } }
      })
    } else if (m.method === 'plugin.request') {
      const output = await handlers.get(m.params.name)(m.params.input)
      if (!win.isDestroyed()) {
        send({ kind: 'res', id: m.id, result: { output } })
      }
    } else if (['Design.svg', 'Design.png'].includes(m.params?.suggestedName)) {
      const data = m.params.data
      await writeFile(
        join(profile, m.params.suggestedName),
        typeof data === 'string' ? data : new Uint8Array(data)
      )
      console.log(`Saved ${m.params.suggestedName}`)
      send({ kind: 'res', id: m.id, result: { status: 'saved' } })
    } else if (m.method === 'editor.applyEdit') {
      await writeFile(file, new Uint8Array(m.params.content.bytes))
      send({ kind: 'res', id: m.id, result: {} })
    }
  })
  win.webContents.on('console-message', (details) => {
    if (['error', 'warning'].includes(details.level)) {
      console.error(details.message.slice(0, 400))
    }
  })
  await win.loadURL(`${scheme.scheme}://${key}/index.html`)
})

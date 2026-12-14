import { chmod } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:net'
import { endpoint } from './endpoint.mjs'

export default function activate(orca) {
  const links = new Map()
  orca.panels.handle('design.connect', async () => {
    const key = randomBytes(24).toString('hex')
    const link = {}
    const server = createServer({ allowHalfOpen: true }, (socket) => {
      socket.on('error', () => socket.destroy())
      socket.setTimeout(15000, () => socket.destroy())
      let body = ''
      socket.setEncoding('utf8')
      socket.on('data', (data) => {
        body += data.toString()
        if (Buffer.byteLength(body) > 200000) {
          socket.destroy()
        }
      })
      socket.on('end', () => {
        if (!link.receive || link.pending || socket.destroyed) {
          socket.end(JSON.stringify({ error: 'Canvas busy or disconnected' }))
          return
        }
        let message
        try {
          message = JSON.parse(body)
        } catch {
          socket.destroy()
          return
        }
        if (message?.key !== key) {
          socket.destroy()
          return
        }
        link.pending = socket
        link.receive({ operations: message.operations ?? null })
      })
    })
    server.maxConnections = 4
    function close() {
      clearTimeout(link.timer)
      links.delete(key)
      link.receive?.({ closed: true })
      link.pending?.destroy()
      server.close()
    }
    link.close = close
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(endpoint(key), resolve)
    })
    if (process.platform !== 'win32') {
      try {
        await chmod(endpoint(key), 0o600)
      } catch (error) {
        server.close()
        throw error
      }
    }
    link.timer = setTimeout(close, 30000)
    links.set(key, link)
    return key
  })
  orca.panels.handle('design.disconnect', ({ key }) => {
    links.get(key)?.close()
    return null
  })
  orca.panels.handle('design.next', ({ key, reply }) => {
    const link = links.get(key)
    if (!link || link.receive) {
      throw new Error('Canvas disconnected')
    }
    link.timer.refresh()
    if (link.pending) {
      link.pending.end(JSON.stringify(reply))
      link.pending = null
    }
    return new Promise((resolve) => {
      const timeout = setTimeout(() => link.receive({ idle: true }), 4000)
      link.receive = (value) => {
        clearTimeout(timeout)
        link.receive = null
        resolve(value)
      }
    })
  })
}

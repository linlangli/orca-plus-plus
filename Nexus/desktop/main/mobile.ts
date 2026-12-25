import { createServer, type Server } from 'node:http'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { remoteCommands, snapshotSchema, type Command } from '../../protocol'
import page from './phone.html?raw'
import script from './phone.js?raw'
const allowed = new Set(['send', 'snapshot', 'stop', 'decide', 'new', 'chat'])
const secret = () => randomBytes(24).toString('hex')
export function mobileControl(
  request: (name: string, command: Command) => Promise<unknown>,
  identify: (name: string) => Promise<{ hostId: string }>
) {
  let server: Server | undefined
  let state: { name: string; url: string; expires: number; connected: boolean } | undefined
  let expiry: NodeJS.Timeout | undefined
  let generation = 0
  function stop() {
    generation++
    clearTimeout(expiry)
    server?.close()
    server?.closeAllConnections()
    server = undefined
    state = undefined
  }
  async function control(name: string, action: unknown) {
    if (action === 'status') {
      return state ?? null
    }
    if (action === 'stop') {
      stop()
      return null
    }
    if (action !== 'start' || typeof name !== 'string') {
      throw new Error('未知操作')
    }
    stop()
    const ticket = generation
    const { hostId } = await identify(name)
    if (ticket !== generation) {
      throw new Error('已取消连接')
    }
    const code = secret()
    const token = secret()
    let origin = ''
    let consumed = false
    const http = createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
      const reject = () => res.writeHead(403).end()
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
      )
      if (
        !state ||
        ticket !== generation ||
        `http://${req.headers.host}` !== origin ||
        Date.now() >= state.expires
      ) {
        return reject()
      }
      if (req.method === 'GET' && (req.url === '/' || req.url === '/phone.js')) {
        const js = req.url === '/phone.js'
        res.setHeader('Content-Type', `${js ? 'text/javascript' : 'text/html'}; charset=utf-8`)
        return res.end(js ? script : page)
      }
      if (
        req.method !== 'POST' ||
        req.headers.origin !== origin ||
        req.headers['content-type'] !== 'application/json'
      ) {
        return reject()
      }
      res.setHeader('Content-Type', 'application/json')
      if (req.url === '/pair' && !consumed && req.headers.authorization === `Bearer ${code}`) {
        consumed = true
        state.connected = true
        state.url = origin
        return res.end(JSON.stringify(token))
      }
      if (!consumed || req.url !== '/call' || req.headers.authorization !== `Bearer ${token}`) {
        return reject()
      }
      try {
        const chunks: Buffer[] = []
        let total = 0
        for await (const chunk of req) {
          total += chunk.length
          if (total > 100000) {
            return reject()
          }
          chunks.push(chunk)
        }
        const parsed = remoteCommands.safeParse(JSON.parse(Buffer.concat(chunks).toString()))
        if (!parsed.success) {
          return reject()
        }
        const command = parsed.data
        if (
          !allowed.has(command.method) ||
          (await identify(name)).hostId !== hostId ||
          ticket !== generation
        ) {
          return reject()
        }
        const result = await request(name, command)
        if (ticket !== generation) {
          return reject()
        }
        if (command.method === 'snapshot' && result) {
          const data = snapshotSchema.parse(result)
          if (data.hostId !== hostId) {
            return reject()
          }
          return res.end(
            JSON.stringify({
              hostName: data.hostName,
              revision: data.revision,
              hasMore: data.hasMore,
              events: data.events,
              projects: data.projects,
              workspaces: data.workspaces.map(({ id, name, projectId }) => ({
                id,
                name,
                projectId
              })),
              sessions: data.sessions.map(
                ({
                  id,
                  workspaceId,
                  title,
                  status,
                  approvalId,
                  approvalText,
                  editApproval,
                  runId
                }) => ({
                  id,
                  workspaceId,
                  title,
                  status,
                  approvalId,
                  approvalText,
                  editApproval,
                  runId
                })
              )
            })
          )
        }
        res.end(JSON.stringify(result ?? null))
      } catch (e) {
        res.statusCode = 400
        res.end(
          JSON.stringify(e instanceof Error && !(e instanceof z.ZodError) ? e.message : '请求无效')
        )
      }
    })
    http.maxConnections = 12
    await new Promise<void>((resolve, reject) => {
      http.once('error', reject)
      http.listen(0, '127.0.0.1', resolve)
    })
    const addr = http.address()
    if (!addr || typeof addr === 'string' || ticket !== generation) {
      http.close()
      throw new Error('手机控制启动失败')
    }
    origin = `http://127.0.0.1:${addr.port}`
    server = http
    expiry = setTimeout(stop, 30 * 60000)
    state = { name, url: `${origin}/#${code}`, connected: false, expires: Date.now() + 30 * 60000 }
    return state
  }
  return { control, stop }
}

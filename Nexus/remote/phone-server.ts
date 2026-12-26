import { createServer } from 'node:http'
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'
import { z } from 'zod'
import { remoteCommands, snapshotSchema, type Command } from '../protocol'
import type { DeviceAccess } from './device-access'
import page from './phone.html'
import script from './phone.js'
import { servePhone } from './phone-serve'

const allowed = new Set(['send', 'snapshot', 'stop', 'decide', 'new', 'chat'])
const secret = () => randomBytes(24).toString('hex')
const signed = z.strictObject({
  key: z.base64().max(180),
  signature: z.base64().max(100),
  nonce: z.string().length(48),
  payload: z.string().max(100000)
})
const pairing = z.strictObject({
  ticket: z.string().length(48),
  name: z.enum(['iPhone', 'iPad', 'Android', '手机'])
})
type Dispatch = (id: string, command: Command) => Promise<unknown>

export async function startPhone(
  origin: string,
  registry: DeviceAccess,
  dispatch: Dispatch,
  disconnected: () => void
) {
  let invitation: { id: string; ticket: string; expires: number } | undefined
  const challenges = new Map<string, number>()
  const lastSeen = new Map<string, number>()
  let active = false
  const http = createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
    const reject = () => res.writeHead(403).end()
    const json = (value: unknown) => {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(value))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    )
    if (
      !active ||
      req.headers['tailscale-funnel-request'] ||
      `https://${req.headers.host}` !== origin
    ) {
      return reject()
    }
    if (req.method === 'GET') {
      if (req.url === '/manifest.webmanifest') {
        return json({ name: 'Nexus', short_name: 'Nexus', start_url: '/', display: 'standalone' })
      }
      if (req.url !== '/' && req.url !== '/phone.js') {
        return reject()
      }
      const js = req.url === '/phone.js'
      res.setHeader(
        'Content-Type',
        js ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8'
      )
      return res.end(js ? script : page)
    }
    if (
      req.method !== 'POST' ||
      req.headers.origin !== origin ||
      req.headers['content-type'] !== 'application/json'
    ) {
      return reject()
    }
    if (req.url === '/challenge') {
      const now = Date.now()
      for (const [id, expires] of challenges) {
        if (expires <= now) {
          challenges.delete(id)
        }
      }
      if (challenges.size >= 512) {
        return res.writeHead(429).end()
      }
      const nonce = secret()
      challenges.set(nonce, now + 30000)
      return json(nonce)
    }
    if (req.url !== '/pair' && req.url !== '/call') {
      return reject()
    }
    try {
      const chunks: Buffer[] = []
      let total = 0
      for await (const chunk of req) {
        total += chunk.length
        if (total > 110000) {
          return reject()
        }
        chunks.push(chunk)
      }
      const { key, signature, nonce, payload } = signed.parse(
        JSON.parse(Buffer.concat(chunks).toString())
      )
      const expires = challenges.get(nonce)
      if (!active || !expires || expires <= Date.now()) {
        return res.writeHead(409).end()
      }
      challenges.delete(nonce)
      const bytes = Buffer.from(key, 'base64')
      const publicKey = createPublicKey({ key: bytes, format: 'der', type: 'spki' })
      if (
        publicKey.asymmetricKeyType !== 'ec' ||
        publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1' ||
        !verify(
          'sha256',
          Buffer.from(JSON.stringify([origin, req.url, nonce, payload])),
          { key: publicKey, dsaEncoding: 'ieee-p1363' },
          Buffer.from(signature, 'base64')
        )
      ) {
        return reject()
      }
      // This registry is isolated from bearer authentication on the desktop transport.
      const fingerprint = createHash('sha256').update(bytes).digest('hex')
      const body = JSON.parse(payload)
      if (req.url === '/pair') {
        const { ticket, name } = pairing.parse(body)
        if (!invitation || invitation.expires <= Date.now() || invitation.ticket !== ticket) {
          return reject()
        }
        invitation = undefined
        const issued = registry.issue(name)
        const device = registry.identify(issued.token)
        if (!device) {
          return reject()
        }
        registry.requestAccess(device, fingerprint)
        return json(true)
      }
      const device = registry.identify(fingerprint)
      if (!device || registry.current(device).ticket) {
        const hash = createHash('sha256').update(fingerprint).digest('hex')
        const pending = registry
          .describe()
          .some(
            (row) =>
              row.status === 'pending' &&
              registry.getDevice(row.deviceId)?.exchangeTokenHash === hash
          )
        if (!pending) {
          return reject()
        }
        res.statusCode = 202
        return json({ pending: true })
      }
      const command = remoteCommands.parse(body)
      if (!allowed.has(command.method)) {
        return reject()
      }
      lastSeen.set(device.deviceId, Date.now())
      const result = await dispatch(device.deviceId, command)
      if (!active || !registry.identify(fingerprint)) {
        return reject()
      }
      if (command.method === 'snapshot' && result) {
        const data = snapshotSchema.parse(result)
        return json({
          hostName: data.hostName,
          revision: data.revision,
          hasMore: data.hasMore,
          events: data.events,
          projects: data.projects,
          workspaces: data.workspaces.map(({ id, name, projectId }) => ({ id, name, projectId })),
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
      }
      return json(result ?? null)
    } catch (reason) {
      res.statusCode = 400
      json(reason instanceof Error && !(reason instanceof z.ZodError) ? reason.message : '请求无效')
    }
  })
  http.maxConnections = 24
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject)
    http.listen(0, '127.0.0.1', resolve)
  })
  let stopServe: (() => void) | undefined
  function close() {
    active = false
    stopServe?.()
    http.close()
    http.closeAllConnections()
  }
  try {
    const address = http.address()
    if (!address || typeof address === 'string') {
      throw new Error('手机服务启动失败')
    }
    stopServe = await servePhone(origin, `http://127.0.0.1:${address.port}`, () => {
      close()
      disconnected()
    })
    active = true
  } catch (reason) {
    close()
    throw reason
  }
  return {
    close,
    online: (id: string) => Date.now() - (lastSeen.get(id) ?? 0) < 15000,
    invite(id: string) {
      invitation = { id, ticket: secret(), expires: Date.now() + 300000 }
    },
    cancel(id: string) {
      if (invitation?.id === id) {
        invitation = undefined
      }
    },
    get invitation() {
      if (!invitation || invitation.expires <= Date.now()) {
        return undefined
      }
      return {
        id: invitation.id,
        url: `${origin}/#${invitation.ticket}`,
        expires: invitation.expires
      }
    }
  }
}

import http from 'node:http'
import https from 'node:https'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import * as zlib from 'node:zlib'
import { onRequest } from './engine/prompt-override.mjs'

const MAX_BODY = 32 * 1024 * 1024
const decoders = new Map([
  ['gzip', zlib.gunzip],
  ['br', zlib.brotliDecompress],
  ['deflate', zlib.inflate],
  ['zstd', zlib.zstdDecompress]
])

const protocols = new Map([
  ['/messages', 'anthropic'],
  ['/messages/count_tokens', 'anthropic'],
  ['/chat/completions', 'chat'],
  ['/responses', 'responses'],
  ['/responses/compact', 'responses']
])

function endpoint(method, path) {
  const suffix = path.replace(/^\/v1(?:beta|alpha)?\//, '/').replace(/\/$/, '')
  if (method === 'GET' && /^\/models(?:\/[\w.:+-]+)?$/.test(suffix)) {
    if (suffix.endsWith('/.') || suffix.endsWith('/..')) {
      return null
    }
    return { suffix, protocol: null }
  }
  if (method !== 'POST') {
    return null
  }
  const protocol = protocols.get(suffix)
  if (protocol) {
    return { suffix, protocol }
  }
  if (/^\/models\/[\w.-]+:(?:generateContent|streamGenerateContent|countTokens)$/.test(suffix)) {
    return { suffix, protocol: 'gemini' }
  }
  return null
}

export function upstreamUrl(raw, ownPort) {
  if (typeof raw !== 'string' || !URL.canParse(raw)) {
    throw new Error('请填写有效的上游 API 地址。')
  }
  const url = new URL(raw)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    url.username ||
    url.password ||
    url.href.includes('?') ||
    url.href.includes('#') ||
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    (local && ownPort && Number(url.port) === ownPort)
  ) {
    throw new Error('请填写上游 API 根地址，使用 HTTPS 或本机 HTTP，不能指向插件自身。')
  }
  return url.href.replace(/\/+$/, '')
}

function identity(route, userAgent) {
  if (route.agent !== 'auto') {
    return route.agent
  }
  const clients = [
    ['claude-desktop', /claude[- ]?desktop/i],
    ['claude-code', /claude-(cli|code)/i],
    ['codex', /codex/i],
    ['gemini-cli', /gemini[-_ ]?cli/i],
    ['workbuddy', /workbuddy/i],
    ['opencode', /opencode/i],
    ['antigravity', /antigravity/i]
  ]
  return clients.find(([, pattern]) => pattern.test(userAgent))?.[0] ?? ''
}

function reject(res, status, message) {
  if (res.headersSent || res.destroyed) {
    res.destroy()
    return
  }
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify({ error: { message } }))
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > MAX_BODY) {
      req.resume()
      return null
    }
    chunks.push(chunk)
  }
  const bytes = Buffer.concat(chunks)
  const encoding = req.headers['content-encoding']?.toLowerCase()
  if (!encoding || encoding === 'identity') {
    return bytes
  }
  const decode = decoders.get(encoding)
  if (!decode) {
    return undefined
  }
  return promisify(decode)(bytes, { maxOutputLength: MAX_BODY })
}

export function processPrompt(raw, protocol, agent, state) {
  if (!state) {
    return raw
  }
  const result = rewrite(raw, protocol, agent, state)
  state.count(agent || 'unknown', result !== raw)
  return result
}

function rewrite(raw, protocol, agent, state) {
  if (!state.options.enabled) {
    return raw
  }
  try {
    const body = JSON.parse(raw.toString('utf8'))
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return raw
    }
    const model = typeof body.model === 'string' ? body.model.slice(0, 128) : ''
    const result = onRequest(body, {
      agent,
      caller: { agent },
      protocol,
      model,
      options: state.options,
      log: state.log
    })
    if (result) {
      return Buffer.from(JSON.stringify(result))
    }
  } catch {
    // Keep the original bytes even if the middleware failed after a partial mutation.
  }
  return raw
}

const requestHeaders = [
  'accept',
  'content-type',
  'user-agent',
  'anthropic-version',
  'anthropic-beta',
  'openai-beta',
  'openai-organization',
  'openai-project',
  'idempotency-key',
  'x-client-request-id',
  'session_id',
  'conversation_id',
  'originator',
  'version',
  'x-stainless-lang',
  'x-goog-api-client',
  'x-codex-turn-state',
  'x-codex-turn-metadata',
  'x-codex-beta-features',
  'x-codex-session-id',
  'x-codex-thread-id',
  'x-codex-window-id',
  'x-codex-subagent',
  'x-codex-installation-id'
]

function forward(req, res, target, key, auth, body) {
  const headers = { 'accept-encoding': 'identity' }
  for (const name of requestHeaders) {
    if (req.headers[name]) {
      headers[name] = req.headers[name]
    }
  }
  if (body) {
    headers['content-length'] = String(body.length)
    headers['content-type'] ??= 'application/json'
  }
  if (auth === 'bearer') {
    headers.authorization = `Bearer ${key}`
  } else {
    headers[auth] = key
  }
  const transport = target.protocol === 'https:' ? https : http
  const upstream = transport.request(target, { method: req.method, headers }, (response) => {
    const outgoing = {}
    for (const [name, value] of Object.entries(response.headers)) {
      if (
        /^(?:content-type|content-encoding|content-length|cache-control|retry-after|request-id|openai-.*|x-(?:request|rate|codex|accel|openai)-.*|anthropic-.*)$/.test(
          name
        )
      ) {
        outgoing[name] = value
      }
    }
    res.writeHead(response.statusCode, outgoing)
    void pipeline(response, res).catch(() => res.destroy())
  })
  res.once('close', () => upstream.destroy())
  upstream.once('error', () => reject(res, 502, '无法连接上游，请检查中转站地址和网络。'))
  upstream.setTimeout(300000, () => upstream.destroy())
  upstream.end(body)
}

async function handle(req, res, state) {
  if (
    req.headers.origin ||
    !['127.0.0.1', 'localhost'].some(
      (host) => req.headers.host === `${host}:${req.socket.localPort}`
    )
  ) {
    return reject(res, 403, '仅允许本机客户端访问。')
  }
  if (!req.url.startsWith('/') || req.url.startsWith('//')) {
    return reject(res, 400, '不支持代理其他地址。')
  }
  const url = new URL(req.url, 'http://127.0.0.1')
  const auth = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1]
  const token =
    auth || req.headers['x-api-key'] || req.headers['x-goog-api-key'] || url.searchParams.get('key')
  const route = state.routes.find((item) => item.token === token)
  if (!route) {
    return reject(res, 401, '无效的本地密钥。')
  }
  const kind = auth ? 'bearer' : req.headers['x-api-key'] ? 'x-api-key' : 'x-goog-api-key'
  return sendModelRequest(req, res, url, route, kind, state)
}

export async function forwardResponses(req, res, baseUrl, key, state) {
  const url = new URL(req.url, 'http://127.0.0.1')
  if (!/^\/v1\/(?:responses(?:\/compact)?|models(?:\/[\w.:+-]+)?)$/.test(url.pathname)) {
    return reject(res, 404, 'Unsupported Responses endpoint.')
  }
  return sendModelRequest(req, res, url, { agent: 'codex', baseUrl, key }, 'bearer', state)
}

async function sendModelRequest(req, res, url, route, kind, state) {
  const api = endpoint(req.method, url.pathname)
  if (!api) {
    return reject(res, 404, '此接口不在模型网关的支持范围内。')
  }
  const base = upstreamUrl(route.baseUrl, req.socket.localPort)
  const target = new URL(base + api.suffix)
  url.searchParams.delete('key')
  target.search = url.searchParams.toString()
  let body
  if (api.protocol) {
    try {
      body = await readBody(req)
    } catch {
      return reject(res, 400, '解压请求失败或请求过大。')
    }
    if (body === null) {
      return reject(res, 413, '请求超过 32 MiB。')
    }
    if (!body) {
      return reject(res, 415, '不支持该压缩格式。')
    }
    const agent = identity(route, req.headers['user-agent'] ?? '')
    body = processPrompt(body, api.protocol, agent, state)
  }
  if (!res.destroyed) {
    forward(req, res, target, route.key, kind, body)
  }
}

export async function listen(state, port) {
  const server = http.createServer((req, res) => {
    void handle(req, res, state).catch(() => reject(res, 502, '转发失败，请检查中转站配置。'))
  })
  server.maxConnections = 128
  // Codex switches to HTTP streaming on 426. Dropping the socket makes it retry WebSocket.
  server.on('upgrade', (_req, socket) => {
    socket.on('error', () => socket.destroy())
    socket.end('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
  })
  await new Promise((resolve, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(port, '127.0.0.1', resolve)
  })
  return server
}

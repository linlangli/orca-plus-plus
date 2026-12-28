import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { responseEvents } from './chat-response'
import { codexPost, post, type Relay } from './transport'

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    if (!Buffer.isBuffer(chunk) || (size += chunk.length) > 32 * 1024 * 1024) {
      throw new Error('请求过大')
    }
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
async function send(res: ServerResponse, chunk: Uint8Array | string, signal: AbortSignal) {
  if (!res.write(chunk)) {
    await once(res, 'drain', { signal })
  }
}
async function copy(response: Response, res: ServerResponse, signal: AbortSignal) {
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error(`中转站返回 HTTP ${response.status}`)
  }
  res.writeHead(200, {
    'content-type': response.headers.get('content-type') ?? 'application/json',
    'cache-control': 'no-store'
  })
  for await (const chunk of response.body) {
    await send(res, chunk, signal)
  }
  res.end()
}
export async function startBridge(relay: Relay, agent: 'codex' | 'gemini', abort: AbortSignal) {
  const key = randomBytes(32).toString('hex')
  const reasoning = new Map<string, string>()
  let chat: boolean | undefined
  let error = ''
  async function forward(req: IncomingMessage, res: ServerResponse) {
    const stop = new AbortController()
    res.once('close', () => stop.abort())
    const signal = AbortSignal.any([abort, stop.signal, AbortSignal.timeout(600000)])
    const url = new URL(req.url ?? '/', 'http://localhost')
    const gemini = agent === 'gemini'
    const authorized = gemini
      ? req.headers['x-goog-api-key'] === key
      : req.headers.authorization === `Bearer ${key}`
    if (!authorized || req.headers.origin || req.method !== 'POST') {
      res.writeHead(403).end()
      return
    }
    if (gemini) {
      const base = `/v1beta/models/${relay.model}:`
      const method = url.pathname.slice(base.length)
      if (
        !url.pathname.startsWith(base) ||
        !['generateContent', 'streamGenerateContent', 'countTokens'].includes(method)
      ) {
        res.writeHead(404).end()
        return
      }
      const body = await readBody(req)
      delete body.tools
      delete body.toolConfig
      const response = await post(
        relay,
        base + method + (method === 'streamGenerateContent' ? '?alt=sse' : ''),
        body,
        signal,
        { 'x-goog-api-key': relay.key }
      )
      return copy(response, res, signal)
    }
    if (req.url !== '/v1/responses') {
      res.writeHead(404).end()
      return
    }
    const { response, converted } = await codexPost(
      relay,
      await readBody(req),
      reasoning,
      signal,
      chat
    )
    chat = !!converted
    if (!converted) {
      return copy(response, res, signal)
    }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
    let sequence = 0
    for await (const event of responseEvents(response, relay.model, converted.names, reasoning)) {
      await send(
        res,
        `event: ${event.type}\ndata: ${JSON.stringify({
          ...event,
          sequence_number: sequence++
        })}\n\n`,
        signal
      )
    }
    res.end()
  }
  const server = createServer((req, res) => {
    void forward(req, res).catch((e) => {
      if (res.destroyed) {
        return
      }
      error =
        e instanceof Error && e.message.startsWith('中转站返回 HTTP ')
          ? e.message
          : '中转请求失败，请核对模型、接口与网络'
      if (res.headersSent) {
        res.destroy()
        return
      }
      res
        .writeHead(400, { 'content-type': 'application/json' })
        .end(JSON.stringify({ error: { message: error } }))
    })
  })
  server.on('upgrade', (_, socket) =>
    socket.end('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('无法启动本机中转')
  }
  return {
    key,
    endpoint: `http://127.0.0.1:${address.port}${agent === 'codex' ? '/v1' : ''}`,
    error: () => error,
    close() {
      server.close()
      server.closeAllConnections()
      reasoning.clear()
    }
  }
}

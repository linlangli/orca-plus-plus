import { forwardResponses, processPrompt } from '../../../../plugins/prompt-override/gateway.mjs'
import { relayPromptState } from '../relay-prompts'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readBody, RelayRefusal } from '../../bots/tool-relay/bot-tool-relay-requests'
import { cancelUnreadResponseBody } from '../../lib/unread-response-body'
import { chatRequest } from './chat-request'
import { responseEvents } from './chat-response'

const active = new Map<string, { id: string; token: string }>()

export function chatBridgeToken(id: string, url: string) {
  const bridge = active.get(url)
  return bridge?.id === id ? bridge.token : null
}

function fail(res: ServerResponse, status: number, message: string) {
  if (res.destroyed) {
    return
  }
  const error = { message, type: 'invalid_request_error', code: 'chat_completions_error' }
  if (res.headersSent) {
    res.end(
      `event: response.failed\ndata: ${JSON.stringify({
        type: 'response.failed',
        response: { status: 'failed', error }
      })}\n\n`
    )
  } else {
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ error }))
  }
}

async function forward(
  req: IncomingMessage,
  res: ServerResponse,
  baseUrl: string,
  key: string,
  reasoning: Map<string, string>,
  promptId: string
) {
  const stop = new AbortController()
  res.once('close', () => stop.abort())
  const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(600000)])
  let chat
  try {
    chat = chatRequest(JSON.parse((await readBody(req)).toString('utf8')), reasoning)
  } catch (error) {
    fail(
      res,
      error instanceof RelayRefusal ? error.status : 400,
      'Cannot convert this request to Chat Completions.'
    )
    return
  }
  const state = relayPromptState(promptId)
  const body = JSON.stringify(chat.body)
  const upstream = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    redirect: 'manual',
    signal,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream'
    },
    body: state ? processPrompt(Buffer.from(body), 'chat', 'codex', state).toString('utf8') : body
  })
  if (!upstream.ok) {
    await cancelUnreadResponseBody(upstream)
    fail(
      res,
      upstream.status === 429 ? 429 : 400,
      `Chat Completions returned HTTP ${upstream.status}. Check the relay, model and tool support.`
    )
    return
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
  let sequence = 0
  for await (const event of responseEvents(upstream, chat.body.model, chat.names, reasoning)) {
    const data = JSON.stringify({ ...event, sequence_number: sequence++ })
    if (!res.write(`event: ${event.type}\ndata: ${data}\n\n`)) {
      await once(res, 'drain', { signal })
    }
  }
  res.end()
}

export async function startChatBridge(
  id: string,
  baseUrl: string,
  key: string,
  promptId = id,
  protocol: 'chat' | 'responses' = 'chat'
) {
  const token = randomBytes(32).toString('hex')
  const reasoning = new Map<string, string>()
  const server = createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${token}` || req.headers.origin) {
      res.writeHead(403).end()
      return
    }
    if (protocol === 'responses') {
      void forwardResponses(req, res, baseUrl, key, relayPromptState(promptId)).catch(() =>
        fail(res, 502, 'Could not complete the relay request.')
      )
      return
    }
    if (req.method !== 'POST' || req.url !== '/v1/responses') {
      fail(res, 400, 'Chat Completions only supports response generation.')
      return
    }
    void forward(req, res, baseUrl, key, reasoning, promptId).catch(() => {
      fail(
        res,
        400,
        'Chat Completions could not complete the response. Check the connection and model capabilities.'
      )
    })
  })
  // A 426 lets Codex use HTTP immediately instead of retrying a WebSocket handshake.
  server.on('upgrade', (_req, socket) =>
    socket.end('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  server.unref()
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Cannot start the local relay bridge')
  }
  const url = `http://127.0.0.1:${address.port}/v1`
  active.set(url, { id, token })
  return {
    url,
    close() {
      if (active.get(url)?.token !== token) {
        return
      }
      active.delete(url)
      server.close()
      server.closeAllConnections()
      reasoning.clear()
    }
  }
}

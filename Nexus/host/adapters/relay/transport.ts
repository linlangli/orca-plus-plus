import * as http from 'node:http'
import * as https from 'node:https'
import { codexEnvironment } from '../orca/codex-stdio'
import { readBoundedResponseText } from './bounded-response-text'
import { chatRequest, object } from './chat-request'

export type Relay = { endpoint: string; key: string; home: string; model: string }
export function baseUrl(endpoint: string) {
  return endpoint.replace(/\/+$/, '').replace(/\/v1(?:beta)?$/, '')
}
export async function post(
  relay: Relay,
  path: string,
  data: unknown,
  signal: AbortSignal,
  extra?: Record<string, string>
) {
  if (relay.model.split('/').some((part) => part === '..' || part === '.')) {
    throw new Error('模型 ID 无效')
  }
  const url = new URL(baseUrl(relay.endpoint) + path)
  const transport = url.protocol === 'https:' ? https : http
  const direct = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  const agent = new transport.Agent(direct ? {} : { proxyEnv: codexEnvironment(relay.home) })
  return new Promise<Response>((resolve, reject) => {
    const req = transport.request(
      url,
      {
        agent,
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          ...(extra ?? { Authorization: `Bearer ${relay.key}` })
        }
      },
      (res) => {
        res.once('close', () => agent.destroy())
        const status = res.statusCode ?? 502
        if (status < 200 || status > 599 || [204, 205, 304].includes(status)) {
          res.destroy()
          reject(new Error('空响应'))
          return
        }
        const reader = res[Symbol.asyncIterator]()
        const stream = new ReadableStream<Uint8Array>({
          async pull(ctrl) {
            const part = await reader.next()
            if (part.done) {
              ctrl.close()
            } else {
              ctrl.enqueue(part.value)
            }
          },
          cancel() {
            res.destroy()
          }
        })
        resolve(
          new Response(stream, {
            status,
            headers: { 'content-type': res.headers['content-type'] ?? 'application/json' }
          })
        )
      }
    )
    req.once('error', (e) => {
      agent.destroy()
      reject(e)
    })
    req.end(JSON.stringify(data))
  })
}
export function preferChat(model: string) {
  return !/^(?:openai\/)?(?:gpt-|o[1-9]|codex)/i.test(model)
}
async function unsupported(response: Response) {
  if ([404, 405, 501].includes(response.status)) {
    await response.body?.cancel()
    return true
  }
  if (![400, 500].includes(response.status)) {
    return false
  }
  try {
    const body = object(JSON.parse(await readBoundedResponseText(response, 65536, 'oversize')))
    const error = object(body.error)
    return (
      ['unsupported_endpoint', 'unsupported_api'].includes(String(error.code)) ||
      (error.code === 'convert_request_failed' &&
        /not implemented|unsupported/i.test(String(error.message)))
    )
  } catch {
    return false
  }
}
export async function codexPost(
  relay: Relay,
  request: unknown,
  reasoning: Map<string, string>,
  signal: AbortSignal,
  first = preferChat(relay.model)
) {
  if (object(request).model !== relay.model) {
    throw new Error('中转模型不匹配')
  }
  for (const chat of [first, !first]) {
    const converted = chat ? chatRequest(request, reasoning) : undefined
    const response = await post(
      relay,
      chat ? '/v1/chat/completions' : '/v1/responses',
      converted?.body ?? request,
      signal
    )
    if (response.ok) {
      return { response, converted }
    }
    if (chat === first && (await unsupported(response))) {
      continue
    }
    await response.body?.cancel()
    throw new Error(`中转站返回 HTTP ${response.status}，请检查模型、权限与协议`)
  }
  throw new Error('中转站协议不兼容')
}

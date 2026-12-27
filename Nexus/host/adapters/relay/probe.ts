import { modelAgent } from '../../../protocol/profiles'
import { readBoundedResponseText } from './bounded-response-text'
import { responseEvents } from './chat-response'
import { object, list, string } from './chat-request'
import { codexPost, post, type Relay } from './transport'
async function test(relay: Relay) {
  const { key, model } = relay
  const signal = AbortSignal.timeout(20000)
  const agent = modelAgent({ model })
  const text = 'Reply OK'
  if (agent === 'codex') {
    const reasoning = new Map<string, string>()
    const { response, converted } = await codexPost(
      relay,
      { model, input: text, max_output_tokens: 128, store: false },
      reasoning,
      signal
    )
    if (converted) {
      let found = false
      for await (const e of responseEvents(response, model, converted.names, reasoning)) {
        if (e.type === 'response.output_text.delta') {
          found = true
        }
      }
      return found
    }
    const result = object(JSON.parse(await readBoundedResponseText(response, 1048576, 'oversize')))
    return list(result.output).some((o) =>
      list(object(o).content).some((v) => string(object(v).text).trim())
    )
  }
  const response =
    agent === 'gemini'
      ? await post(
          relay,
          `/v1beta/models/${model}:generateContent`,
          {
            contents: [{ role: 'user', parts: [{ text }] }],
            generationConfig: { maxOutputTokens: 128 }
          },
          signal,
          { 'x-goog-api-key': key }
        )
      : await post(
          relay,
          '/v1/messages',
          { model, messages: [{ role: 'user', content: text }], max_tokens: 128 },
          signal,
          { 'anthropic-version': '2023-06-01', 'x-api-key': key }
        )
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`中转站返回 HTTP ${response.status}`)
  }
  const result = object(JSON.parse(await readBoundedResponseText(response, 1048576, 'oversize')))
  const parts =
    agent === 'gemini' ? object(object(list(result.candidates)[0]).content).parts : result.content
  return list(parts).some((v) => string(object(v).text).trim())
}
export async function testRelay(relay: Relay) {
  const ok = await test(relay).catch((e) => {
    if (e instanceof Error && e.message.startsWith('中转站返回 HTTP ')) {
      throw e
    }
    throw new Error('无法验证中转站，请检查模型协议与网络')
  })
  if (!ok) {
    throw new Error('未收到有效文本，请检查模型与协议')
  }
}

import { randomUUID } from 'node:crypto'
import { createParser } from 'eventsource-parser'
import { readBoundedResponseText } from '../../lib/bounded-response-text'
import { list, object, string, type ChatTool } from './chat-request'

const MAX_BYTES = 16 * 1024 * 1024

async function* chunks(response: Response) {
  if (response.headers.get('content-type')?.includes('application/json')) {
    yield object(
      JSON.parse(await readBoundedResponseText(response, MAX_BYTES, 'Oversize response'))
    )
    return
  }
  if (!response.body) {
    throw new Error('Missing stream')
  }
  const events: string[] = []
  const parser = createParser({ onEvent: (event) => events.push(event.data) })
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) {
        break
      }
      bytes += value.byteLength
      if (bytes > MAX_BYTES) {
        throw new Error('Oversize stream')
      }
      parser.feed(decoder.decode(value, { stream: true }))
      for (const data of events) {
        if (data.trim() === '[DONE]') {
          return
        }
        if (data.trim()) {
          yield object(JSON.parse(data))
        }
      }
      events.length = 0
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

type Call = { id: string; name: string; args: string }

function toolItem(call: Call, names: Map<string, ChatTool>) {
  const tool = names.get(call.name)
  if (!tool) {
    throw new Error('Unknown tool')
  }
  const id = `fc_${randomUUID()}`
  const common = {
    id,
    call_id: call.id || `call_${randomUUID()}`,
    name: tool.name,
    namespace: tool.namespace,
    status: 'completed'
  }
  if (tool.custom) {
    const { input } = object(JSON.parse(call.args))
    if (typeof input !== 'string') {
      throw new Error('Invalid tool input')
    }
    return { ...common, type: 'custom_tool_call', input }
  }
  return { ...common, type: 'function_call', arguments: call.args }
}

export async function* responseEvents(
  response: Response,
  model: string,
  names: Map<string, ChatTool>,
  reasoning: Map<string, string>
) {
  const id = `resp_${randomUUID()}`
  const base = { id, object: 'response', model }
  const message = { id: `msg_${randomUUID()}`, type: 'message', role: 'assistant' }
  const calls = new Map<number, Call>()
  let content = ''
  let thinking = ''
  let finish = ''
  let usage
  yield { type: 'response.created', response: { ...base, status: 'in_progress', output: [] } }
  for await (const chunk of chunks(response)) {
    if (chunk.error) {
      throw new Error('Upstream stream error')
    }
    if (chunk.usage) {
      const counts = object(chunk.usage)
      usage = {
        input_tokens: counts.prompt_tokens,
        output_tokens: counts.completion_tokens,
        total_tokens: counts.total_tokens
      }
    }
    const first = list(chunk.choices)[0]
    if (!first) {
      continue
    }
    const choice = object(first)
    finish = string(choice.finish_reason) || finish
    const delta = object(choice.delta ?? choice.message ?? {})
    thinking += string(delta.reasoning_content)
    const part = string(delta.content)
    if (part) {
      if (!content) {
        yield {
          type: 'response.output_item.added',
          output_index: 0,
          item: { ...message, status: 'in_progress', content: [] }
        }
      }
      content += part
      yield {
        type: 'response.output_text.delta',
        output_index: 0,
        item_id: message.id,
        content_index: 0,
        delta: part
      }
    }
    for (const [position, raw] of list(delta.tool_calls).entries()) {
      const tool = object(raw)
      const index = typeof tool.index === 'number' ? tool.index : position
      const call = calls.get(index) ?? { id: '', name: '', args: '' }
      const fn = object(tool.function ?? {})
      call.id = string(tool.id) || call.id
      call.name += string(fn.name)
      call.args += string(fn.arguments)
      calls.set(index, call)
    }
  }
  if (!['stop', 'tool_calls'].includes(finish) || (!content && !calls.size)) {
    throw new Error('Incomplete response')
  }
  const tools = Array.from(calls.values(), (call) => toolItem(call, names))
  const output: Record<string, unknown>[] = []
  if (content) {
    const item = {
      ...message,
      status: 'completed',
      content: [{ type: 'output_text', text: content, annotations: [] }]
    }
    yield { type: 'response.output_item.done', output_index: 0, item }
    output.push(item)
  }
  for (const item of tools) {
    // Some reasoning models require the preceding thinking on the next tool turn.
    if (thinking && thinking.length <= 65536) {
      if (reasoning.size >= 64) {
        reasoning.delete(reasoning.keys().next().value ?? '')
      }
      reasoning.set(item.call_id, thinking)
    }
    yield {
      type: 'response.output_item.added',
      output_index: output.length,
      item: { ...item, status: 'in_progress', arguments: '', input: '' }
    }
    yield { type: 'response.output_item.done', output_index: output.length, item }
    output.push(item)
  }
  yield { type: 'response.completed', response: { ...base, status: 'completed', output, usage } }
}

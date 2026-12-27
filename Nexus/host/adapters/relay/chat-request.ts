import { createHash } from 'node:crypto'

export type ChatTool = { name: string; namespace?: string; custom: boolean }
type JsonObject = Record<string, unknown>

export function object(value: unknown): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected an object')
  }
  return Object.fromEntries(Object.entries(value))
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function string(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function toolName(name: string, namespace?: string): string {
  if (!namespace && /^[a-zA-Z0-9_-]{1,64}$/.test(name)) {
    return name
  }
  const suffix = createHash('sha256')
    .update(JSON.stringify([namespace, name]))
    .digest('hex')
    .slice(0, 16)
  return `${name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 45)}_${suffix}`
}

function chatTools(tools: unknown, names: Map<string, ChatTool>, namespace?: string): JsonObject[] {
  return list(tools).flatMap((raw): JsonObject[] => {
    const tool = object(raw)
    const name = string(tool.name)
    if (!name) {
      return []
    }
    if (tool.type === 'namespace' && !namespace) {
      return chatTools(tool.tools, names, name)
    }
    const custom = tool.type === 'custom'
    if (!custom && tool.type !== 'function') {
      return []
    }
    const alias = toolName(name, namespace)
    if (names.has(alias)) {
      throw new Error('Duplicate function name')
    }
    names.set(alias, { name, namespace, custom })
    const parameters = custom
      ? { type: 'object', properties: { input: { type: 'string' } }, required: ['input'] }
      : (tool.parameters ?? { type: 'object', properties: {} })
    return [
      {
        type: 'function',
        function: { name: alias, description: string(tool.description), parameters }
      }
    ]
  })
}

function text(content: unknown): string {
  if (typeof content === 'string') {
    return content
  }
  return list(content)
    .map((part) => string(object(part).text))
    .join('\n')
}

function messageContent(role: string, content: unknown) {
  const parts = list(content).map(object)
  if (role === 'user' && parts.some((p) => p.type === 'input_image')) {
    return parts.map((p) =>
      p.type === 'input_image'
        ? { type: 'image_url', image_url: { url: string(p.image_url) } }
        : { type: 'text', text: string(p.text) }
    )
  }
  return text(content)
}

function chatMessages(request: JsonObject, reasoning: Map<string, string>) {
  const messages: JsonObject[] = []
  if (request.instructions) {
    messages.push({ role: 'system', content: string(request.instructions) })
  }
  if (typeof request.input === 'string') {
    messages.push({ role: 'user', content: request.input })
  }
  const items = list(request.input).map(object)
  const outputs = new Map<string, string>()
  for (const item of items) {
    if (item.type === 'function_call_output' || item.type === 'custom_tool_call_output') {
      outputs.set(string(item.call_id), text(item.output))
    }
  }
  for (const item of items) {
    const role = item.role === 'developer' ? 'system' : string(item.role)
    if (['system', 'user', 'assistant'].includes(role)) {
      const content = messageContent(role, item.content)
      if (content) {
        messages.push({ role, content })
      }
    } else if (item.type === 'function_call' || item.type === 'custom_tool_call') {
      const id = string(item.call_id)
      if (!id || !outputs.has(id)) {
        continue
      }
      const name = toolName(string(item.name), string(item.namespace) || undefined)
      const args =
        item.type === 'custom_tool_call'
          ? JSON.stringify({ input: item.input })
          : string(item.arguments)
      const call = { type: 'function', id, function: { name, arguments: args } }
      messages.push({
        role: 'assistant',
        content: null,
        tool_calls: [call],
        reasoning_content: reasoning.get(id)
      })
      messages.push({ role: 'tool', tool_call_id: id, content: outputs.get(id) })
      outputs.delete(id)
    }
  }
  return messages
}

export function chatRequest(value: unknown, reasoning: Map<string, string>) {
  const request = object(value)
  const model = string(request.model)
  const messages = chatMessages(request, reasoning)
  if (!model || !messages.length || request.previous_response_id) {
    throw new Error('Expected a complete conversation')
  }
  const names = new Map<string, ChatTool>()
  const tools = chatTools(request.tools, names)
  const body = {
    model,
    messages,
    stream: true,
    ...(tools.length ? { tools } : {}),
    ...(typeof request.max_output_tokens === 'number'
      ? { max_tokens: request.max_output_tokens }
      : {})
  }
  return { body, names }
}

import { createServer } from 'node:http'

export const inputs = []
export const toolsets = []
export const server = createServer(async (req, res) => {
  if (!req.url.includes('responses')) {
    res.writeHead(404)
    res.end()
    return
  }
  let raw = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    raw += chunk
  }
  const body = JSON.parse(raw)
  const input = JSON.stringify(body.input)
  inputs.push(input)
  toolsets.push(body.tools.map((tool) => tool.name))
  const n = inputs.length
  if (body.input.findLast((m) => m.role === 'user')?.content?.[0]?.text === 'interrupt-this-turn') {
    return
  }
  const response = {
    id: `resp_${n}`,
    object: 'response',
    status: 'in_progress',
    output: [],
    model: 'test-model'
  }
  let item = {
    id: `msg_${n}`,
    type: 'message',
    role: 'assistant',
    content: [{ type: 'output_text', text: `reply-${n}` }]
  }
  const start = body.input.findLastIndex((m) => m.role === 'user')
  const edit = body.input[start]?.content?.[0]?.text
  const calls = body.input.slice(start).filter((m) => m.type === 'function_call_output').length
  const creating = edit === 'add-note' || edit === 'add-empty'
  const deleting = edit === 'delete-note'
  if ((edit?.startsWith('review-edit-') || deleting || creating) && calls < (creating ? 1 : 2)) {
    const path =
      creating || deleting ? 'note.md' : edit === 'review-edit-link' ? 'link.md' : 'example.md'
    const args = creating
      ? { path, content: edit === 'add-empty' ? '' : 'New note\n' }
      : calls && !deleting
        ? { path, old_text: 'Original', new_text: edit.slice(12) }
        : { path }
    item = {
      id: `fc_${n}`,
      call_id: `call_${n}`,
      type: 'function_call',
      name: creating
        ? 'nexus_create_file'
        : !calls
          ? 'nexus_read_file'
          : deleting
            ? 'nexus_delete_file'
            : 'nexus_edit_file',
      arguments: JSON.stringify(args)
    }
  }
  if (body.input.at(-1)?.content?.[0]?.text === 'ask-before-exec') {
    const tools = body.tools.map((t) => t.name)
    const name = tools.includes('exec_command') ? 'exec_command' : 'shell_command'
    const args = name === 'exec_command' ? { cmd: 'node --version' } : { command: 'node --version' }
    item = {
      id: `fc_${n}`,
      call_id: `call_${n}`,
      type: 'function_call',
      name,
      arguments: JSON.stringify(args)
    }
  }
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const event = (type, obj) =>
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...obj })}\n\n`)
  event('response.created', { response })
  event('response.output_item.added', {
    item: item.type === 'message' ? { ...item, content: [] } : item,
    output_index: 0
  })
  if (item.type === 'message') {
    event('response.output_text.delta', {
      delta: item.content[0].text,
      item_id: item.id,
      output_index: 0,
      content_index: 0
    })
  }
  event('response.output_item.done', { item, output_index: 0 })
  event('response.completed', {
    response: {
      ...response,
      status: 'completed',
      output: [item],
      usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 }
    }
  })
  res.end()
})

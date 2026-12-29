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
  const prompt = body.input.at(-1)?.content?.[0]?.text
  let output = [item]
  if (prompt === 'ask-before-exec' || prompt === 'parallel-commands') {
    const name = body.tools.some((t) => t.name === 'exec_command')
      ? 'exec_command'
      : 'shell_command'
    const commands =
      prompt === 'parallel-commands' ? ['node --version', 'node -v'] : ['node --version']
    output = commands.map((cmd, index) => ({
      id: `fc_${n}_${index}`,
      call_id: `call_${n}_${index}`,
      type: 'function_call',
      name,
      arguments: JSON.stringify(name === 'exec_command' ? { cmd } : { command: cmd })
    }))
  }
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const event = (type, obj) =>
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...obj })}\n\n`)
  event('response.created', { response })
  for (const [output_index, part] of output.entries()) {
    event('response.output_item.added', {
      item: part.type === 'message' ? { ...part, content: [] } : part,
      output_index
    })
    if (part.type === 'message') {
      event('response.output_text.delta', {
        delta: part.content[0].text,
        item_id: part.id,
        output_index,
        content_index: 0
      })
    }
    event('response.output_item.done', { item: part, output_index })
  }
  event('response.completed', {
    response: {
      ...response,
      status: 'completed',
      output,
      usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 }
    }
  })
  res.end()
})

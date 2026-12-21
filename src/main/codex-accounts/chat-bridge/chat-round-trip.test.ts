import { expect, it } from 'vitest'
import { chatRequest } from './chat-request'
import { responseEvents } from './chat-response'

it('preserves a tool call and its paired output across split chat chunks', async () => {
  const reasoning = new Map<string, string>()
  const request = {
    model: 'example',
    tools: [{ type: 'function', name: 'read_file' }],
    input: [{ role: 'user', content: 'read' }]
  }
  const { names } = chatRequest(request, reasoning)
  const chunks = [
    {
      delta: {
        reasoning_content: 'context',
        tool_calls: [
          { index: 0, id: 'call_1', function: { name: 'read_file', arguments: '{"path":' } }
        ]
      }
    },
    {
      delta: { tool_calls: [{ index: 0, function: { arguments: '"说明.md"}' } }] },
      finish_reason: 'tool_calls'
    }
  ]
  const upstream = new Response(
    `${chunks.map((choice) => `data: ${JSON.stringify({ choices: [choice] })}\n\n`).join('')}data: [DONE]\n\n`
  )
  const input: unknown[] = [...request.input]
  for await (const event of responseEvents(upstream, 'example', names, reasoning)) {
    if (event.type === 'response.output_item.done') {
      input.push(event.item)
    }
  }
  input.push({ type: 'function_call_output', call_id: 'call_1', output: 'complete' })
  const { body } = chatRequest({ ...request, input }, reasoning)
  expect(body.messages).toEqual([
    { role: 'user', content: 'read' },
    {
      role: 'assistant',
      content: null,
      reasoning_content: 'context',
      tool_calls: [
        {
          id: 'call_1',
          type: 'function',
          function: { name: 'read_file', arguments: '{"path":"说明.md"}' }
        }
      ]
    },
    { role: 'tool', tool_call_id: 'call_1', content: 'complete' }
  ])
})

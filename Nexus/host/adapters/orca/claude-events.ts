import { readRecord } from '../../../core/main/codex/app-server/codex-item-field-readers'
import { redactString } from '../../../core/shared/observability/redactor'
import type { AgentInput } from './agent-input'

const verbs = new Map([
  ['Bash', '执行命令'],
  ['Read', '读取文件'],
  ['Glob', '搜索'],
  ['Grep', '搜索'],
  ['Edit', '编辑文件'],
  ['Write', '写入文件']
])
export function nativeClaudeEvents(emit: AgentInput['onEvent'], nextStep: () => number) {
  const steps = new Map<string, { step: number; command: boolean }>()
  return (frame: Record<string, unknown>) => {
    if (frame.type !== 'assistant' && frame.type !== 'user') {
      return
    }
    const content = readRecord(frame.message).content
    if (!Array.isArray(content)) {
      return
    }
    for (const part of content) {
      const block = readRecord(part)
      if (block.type === 'tool_use' && typeof block.id === 'string' && !steps.has(block.id)) {
        const verb = verbs.get(String(block.name))
        if (!verb) {
          continue
        }
        const input = readRecord(block.input)
        const detail = input.command ?? input.file_path ?? input.pattern
        const step = nextStep()
        steps.set(block.id, { step, command: block.name === 'Bash' })
        emit('tool', redactString(verb + (typeof detail === 'string' ? ` · ${detail}` : '')), {
          step,
          phase: 'started'
        })
      } else if (block.type === 'tool_result' && typeof block.tool_use_id === 'string') {
        const call = steps.get(block.tool_use_id)
        if (call) {
          const result = block.is_error ? '失败' : '完成'
          const output =
            call.command && typeof block.content === 'string'
              ? redactString(block.content.slice(0, 65536))
              : ''
          emit('tool', output ? `${result}\n${output}` : result, {
            step: call.step,
            phase: 'completed'
          })
        }
      }
    }
  }
}

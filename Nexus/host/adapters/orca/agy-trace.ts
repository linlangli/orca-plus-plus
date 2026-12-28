import { planTrace } from './codex-tool-trace'
import type { AgentInput } from './agent-input'
import { readRecord } from '../../../core/main/codex/app-server/codex-item-field-readers'
import { redactString } from '../../../core/shared/observability/redactor'

export function trackAgyTools(input: AgentInput) {
  const calls = new Map<string, { step: number; start: number }>()
  let next = 0
  return (u: Record<string, unknown>) => {
    const id = typeof u.toolCallId === 'string' ? u.toolCallId : ''
    const prior = calls.get(id)
    const done = u.status === 'completed' || u.status === 'failed'
    const text = agyTrace(u, input.cwd, done, prior?.start)
    if (!text) {
      return
    }
    if (!id) {
      return input.onEvent('tool', text)
    }
    const call = prior ?? { step: ++next, start: Date.now() }
    if (done) {
      calls.delete(id)
    } else if (!prior) {
      calls.set(id, call)
    }
    const phase = done ? 'completed' : prior ? 'output' : 'started'
    input.onEvent('tool', phase === 'output' ? `\n${text}` : text, { step: call.step, phase })
  }
}

function agyTrace(u: Record<string, unknown>, cwd: string, done: boolean, start?: number) {
  const raw = readRecord(u.rawInput)
  const result = readRecord(u.rawOutput)
  const command = raw.CommandLine ?? raw.command_line ?? raw.commandLine ?? raw.command
  const exitCode = result.exitCode ?? result.exit_code
  const output = result.combinedOutput ?? result.combined_output ?? result.stdout
  const verb =
    u.kind === 'execute'
      ? '执行命令'
      : u.kind === 'read'
        ? '读取文件'
        : u.kind === 'edit'
          ? '文件变更'
          : u.kind === 'search'
            ? '搜索'
            : 'Antigravity'
  const head = done
    ? [
        u.status === 'failed' || (typeof exitCode === 'number' && exitCode !== 0) ? '失败' : '完成',
        typeof exitCode === 'number' ? `退出码 ${exitCode}` : null,
        u.title,
        start ? `${Date.now() - start} ms` : null
      ]
    : [verb, u.title]
  const body = Array.isArray(u.content)
    ? u.content
        .map((v) => readRecord(readRecord(v).content).text)
        .filter((v) => typeof v === 'string')
    : []
  if (!done && !u.title && !body.length && !command && !u.kind) {
    return
  }
  const lines = [
    head.filter(Boolean).join(' · '),
    typeof command === 'string' && u.title !== command ? command : null,
    u.kind === 'execute'
      ? `工作目录 · ${String(raw.Cwd ?? raw.WorkingDirectory ?? raw.working_dir ?? raw.workingDir ?? raw.cwd ?? cwd)}`
      : null,
    ...body,
    done && typeof output === 'string' && !body.includes(output) ? output : null
  ]
  const value = redactString(lines.filter(Boolean).join('\n'))
  return value.length > 64000 ? `${value.slice(0, 64000)}\n输出已截断` : value
}

export function agyProgress(input: AgentInput, u: Record<string, unknown>) {
  const { used, size } = u
  if (
    u.sessionUpdate === 'usage_update' &&
    typeof used === 'number' &&
    Number.isSafeInteger(used) &&
    used > 0 &&
    typeof size === 'number' &&
    Number.isSafeInteger(size) &&
    size >= used
  ) {
    input.onContext({ usedTokens: used, windowTokens: size })
  }
  if (u.sessionUpdate === 'plan' && Array.isArray(u.entries)) {
    const steps = u.entries
      .map(readRecord)
      .filter((e) => typeof e.content === 'string' && e.content)
      .map((e) => ({
        step: e.content,
        status: e.status === 'in_progress' ? 'inProgress' : e.status
      }))
    if (steps.length) {
      input.onEvent('tool', planTrace(steps).slice(0, 64000))
    }
  }
}

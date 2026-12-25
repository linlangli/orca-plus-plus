import { readRecord } from '../../../../src/main/codex/app-server/codex-item-field-readers'
import { redactString } from '../../../../src/shared/observability/redactor'

export function agyTrace(u: Record<string, unknown>, calls: Map<string, number>, cwd: string) {
  const id = typeof u.toolCallId === 'string' ? u.toolCallId : ''
  const start = calls.get(id)
  const done = u.status === 'completed' || u.status === 'failed'
  if (done) {
    calls.delete(id)
  } else if (id && !start) {
    calls.set(id, Date.now())
  }
  const raw = readRecord(u.rawInput)
  const result = readRecord(u.rawOutput)
  const command = raw.CommandLine ?? raw.command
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
        u.status === 'failed' ? '失败' : '完成',
        u.title,
        typeof result.exitCode === 'number' ? `退出码 ${result.exitCode}` : null,
        start ? `${Date.now() - start} ms` : null
      ]
    : [verb, u.title]
  const body = Array.isArray(u.content)
    ? u.content
        .map((v) => readRecord(readRecord(v).content).text)
        .filter((v) => typeof v === 'string')
    : []
  if (!done && !u.title && !body.length && !command) {
    return
  }
  const lines = [
    head.filter(Boolean).join(' · '),
    typeof command === 'string' && u.title !== command ? command : null,
    u.kind === 'execute' ? `工作目录 · ${String(raw.Cwd ?? raw.cwd ?? cwd)}` : null,
    ...body
  ]
  const value = redactString(lines.filter(Boolean).join('\n'))
  return value.length > 64000 ? `${value.slice(0, 64000)}\n输出已截断` : value
}

import {
  FileDiff,
  FileText,
  Globe,
  ListChecks,
  Search,
  ShieldCheck,
  Terminal,
  Wrench
} from 'lucide-react'
import type { Snapshot } from '../../protocol'
import { mergeSessionDeltas } from './search-snapshot'
export type Entry = Snapshot['events'][number]
export type Trace = { type: 'trace'; sequence: number; runId: string; steps: Entry[][] }
export const icons = new Map([
  ['修改文件', FileDiff],
  ['编辑文件', FileDiff],
  ['写入文件', FileDiff],
  ['创建文件', FileDiff],
  ['删除文件', FileDiff],
  ['读取', FileText],
  ['读取文件', FileText],
  ['执行命令', Terminal],
  ['搜索', Search],
  ['列出文件', ListChecks],
  ['执行计划', ListChecks],
  ['文件变更', FileDiff],
  ['网页搜索', Globe],
  ['技能', Wrench],
  ['项目工具', Wrench],
  ['MCP', Wrench]
])
const traces = new Set(['tool', 'approval', 'edit', 'decision', 'change'])

export function transcript(events: Entry[]) {
  const rows: (Entry | Trace)[] = []
  const changes = new Set<string>()
  const tools = new Map<string, Entry[]>()
  const replies = new Map<string, string>()
  for (const entry of mergeSessionDeltas(events)) {
    const { type, runId, sequence, text } = entry
    if (type === 'change') {
      changes.add(runId)
    }
    if (type === 'delta') {
      const prior = replies.get(runId)
      replies.set(runId, prior ? `${prior}\n\n${text}` : text)
    }
    if (type === 'tool' && entry.toolStep) {
      const key = `${runId}/${entry.toolStep}`
      const existing = tools.get(key)
      if (existing) {
        const last = existing.at(-1)
        if (entry.toolPhase === 'output' && last?.toolStep === entry.toolStep) {
          existing[existing.length - 1] = { ...last, text: last.text + text }
        } else {
          existing.push(entry)
        }
        continue
      }
      const step = [entry]
      tools.set(key, step)
      const row = rows.at(-1)
      if (row?.type === 'trace' && row.runId === runId) {
        row.steps.push(step)
      } else {
        rows.push({ type: 'trace', sequence, runId, steps: [step] })
      }
    } else if (traces.has(type)) {
      const row = rows.at(-1)
      if (row?.type !== 'trace' || row.runId !== runId) {
        rows.push({ type: 'trace', sequence, runId, steps: [[entry]] })
        continue
      }
      const step = row.steps.at(-1)
      if (
        !step ||
        type === 'edit' ||
        (type === 'change' && step[0].type !== 'edit') ||
        (type === 'tool' && icons.has(title(entry).split(' · ', 1)[0]))
      ) {
        row.steps.push([entry])
      } else {
        step.push(entry)
      }
    } else {
      rows.push(entry)
    }
  }
  return { rows, changes, replies }
}

export function title(entry: Entry) {
  return entry.text.split('\n', 1)[0]
}

export function traceDetails(items: Entry[]) {
  return items
    .map((item, index) => {
      const previous = items[index - 1]
      if (item.type === 'approval' && previous?.type === 'tool') {
        const [request, cwd, command, ...more] = item.text.split('\n')
        if (
          command &&
          !more.length &&
          previous.text === `执行命令 · ${command}\n工作目录 · ${cwd}`
        ) {
          return request
        }
      }
      return item.text
    })
    .join('\n')
}

export function traceSummary(items: Entry[]) {
  const first = items[0]
  const label = title(first).replace(
    /^(执行命令 · )(?:\/bin\/|\/usr\/bin\/)?(?:zsh|bash|sh) -l?c '([^']+)'$/,
    '$1$2'
  )
  const [verb, ...parts] = label.split(' · ')
  const status = items.findLast(
    (e) =>
      e.type === 'tool' &&
      e.toolPhase !== 'output' &&
      /^(?:完成|失败|已拒绝|结束)(?: · |$)/.test(title(e))
  )
  const failed = items.some(
    (e) => e.type === 'tool' && e.toolPhase !== 'output' && /^失败(?: · |$)/.test(title(e))
  )
  const declined =
    items.some((e) => e.type === 'decision' && e.text.includes('拒绝')) ||
    (!!status && title(status).startsWith('已拒绝'))
  const duration = status && title(status).match(/\d+(?:\.\d+)? (?:m?s)$/)?.[0]
  const Icon =
    icons.get(verb) ??
    (first.type === 'tool'
      ? Terminal
      : first.type === 'change' || first.type === 'edit'
        ? FileDiff
        : ShieldCheck)
  const completed = status
    ? title(status).startsWith('完成')
    : items.some((e) => e.type === 'change')
  return { Icon, target: parts.join(' · '), verb, failed, declined, duration, completed, status }
}

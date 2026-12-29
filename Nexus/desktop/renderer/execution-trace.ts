import {
  BookOpen,
  ExternalLink,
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
  ['浏览器', Globe],
  ['系统浏览器', ExternalLink],
  ['打开网页', Globe],
  ['页内查找', Search],
  ['技能', BookOpen],
  ['项目工具', Wrench],
  ['MCP', Wrench]
])
const traces = new Set(['tool', 'approval', 'edit', 'decision', 'change'])

export function transcript(events: Entry[]) {
  const rows: (Entry | Trace)[] = []
  const changes = new Set<string>()
  const tools = new Map<string, Entry[]>()
  const legacyApproval = new Map<string, Entry[]>()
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
    if (entry.toolStep && traces.has(type)) {
      const key = `${runId}/${entry.toolStep}`
      const existing = tools.get(key)
      if (existing) {
        const last = existing.at(-1)
        if (entry.toolPhase === 'started' && existing[0].type !== 'tool') {
          existing.unshift(entry)
        } else if (
          entry.toolPhase === 'output' &&
          last?.type === 'tool' &&
          last.toolStep === entry.toolStep
        ) {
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
      if (type === 'approval' && text.startsWith('允许本次命令突破只读限制？\n')) {
        const [, cwd, ...command] = text.split('\n')
        const expected = `执行命令 · ${command.join('\n')}\n工作目录 · ${cwd}`
        const matches = Array.from(tools.values()).filter(
          (step) =>
            step[0].runId === runId &&
            step[0].text === expected &&
            !step.some((e) => e.toolPhase === 'completed')
        )
        const match = matches.length === 1 ? matches[0] : undefined
        const step = match ?? []
        step.push(entry)
        if (!match) {
          rows.push({ type: 'trace', sequence, runId, steps: [step] })
        }
        legacyApproval.set(runId, step)
        continue
      }
      if (type === 'decision' && legacyApproval.has(runId)) {
        legacyApproval.get(runId)?.push(entry)
        legacyApproval.delete(runId)
        continue
      }
      const row = rows.at(-1)
      if (row?.type !== 'trace' || row.runId !== runId) {
        rows.push({ type: 'trace', sequence, runId, steps: [[entry]] })
        continue
      }
      const step = row.steps.at(-1)
      if (
        !step ||
        type === 'edit' ||
        (type === 'change' && !step.some((e) => e.type === 'edit')) ||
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

export type OperationField = { label: string; value: string }

export function traceDetails(items: Entry[], fields?: OperationField[], status?: Entry) {
  if (fields) {
    return [
      title(items[0]).replace(/ · $/, ''),
      ...fields.map((f) => `${f.label} · ${f.value}`),
      status && title(status)
    ]
      .filter(Boolean)
      .join('\n')
  }
  return items
    .map((item, index) => {
      const previous = items[index - 1]
      if (item.type === 'approval' && previous?.type === 'tool') {
        const [command, cwd] = previous.text.split('\n')
        if (command.startsWith('执行命令 · ') && cwd?.startsWith('工作目录 · ')) {
          const details = `\n${cwd.slice('工作目录 · '.length)}\n${command.slice('执行命令 · '.length)}`
          if (item.text.endsWith(details)) {
            return item.text.slice(0, -details.length)
          }
        }
      }
      return item.text
    })
    .join('\n')
}

function operationFields(verb: string, target: string, items: Entry[], status?: Entry) {
  if (!['网页搜索', '浏览器', '项目工具', '技能', 'MCP'].includes(verb)) {
    return
  }
  const fields: OperationField[] = []
  const seen = new Set<string>()
  for (const item of items) {
    if (verb === '浏览器' && item.type === 'approval') {
      continue
    }
    if (item.type === 'approval' || item.type === 'decision') {
      if (
        item.type === 'approval' &&
        verb === 'MCP' &&
        title(item) === title(items[0]) &&
        fields.some((f) => f.label === '参数')
      ) {
        fields.push({ label: '审批请求', value: '本次调用需要确认' })
        continue
      }
      fields.push({ label: item.type === 'approval' ? '审批请求' : '审批结果', value: item.text })
      continue
    }
    if (item.type !== 'tool' || (item !== items[0] && item !== status)) {
      return
    }
    for (const line of item.text.split('\n').slice(1)) {
      const split = line.indexOf(' · ')
      if (split < 1 || !/^[\p{Script=Han}]+$/u.test(line.slice(0, split))) {
        return
      }
      if (!seen.has(line)) {
        fields.push({ label: line.slice(0, split), value: line.slice(split + 3) })
        seen.add(line)
      }
    }
  }
  if (verb === '网页搜索') {
    if (target && !fields.length) {
      fields.push({ label: '搜索词', value: target })
    }
    if (!fields.length && status) {
      fields.push({ label: '详情', value: '这次网页操作未记录搜索词或网址' })
    }
  } else if (verb === '项目工具' && !target && !fields.length && status) {
    fields.push({ label: '详情', value: '这次调用未记录工具名称或参数' })
  } else if (verb === '技能' && !fields.length && status) {
    fields.push({ label: '详情', value: '这次调用未记录技能来源或参数' })
  }
  return fields.length ? fields : undefined
}

export function traceSummary(items: Entry[]) {
  const first = items[0]
  const label = title(first).replace(
    /^(执行命令 · )(?:\/bin\/|\/usr\/bin\/)?(?:zsh|bash|sh) -l?c '([^']+)'$/,
    '$1$2'
  )
  const [kind, ...parts] = label.split(' · ')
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
  let verb = kind
  let target = parts.join(' · ')
  const fields = operationFields(kind, target, items, status)
  const field = (name: string) => fields?.find((f) => f.label === name)?.value
  const web = kind === '网页搜索'
  let extraQueries = 0
  if (web && fields) {
    const queries = fields.filter((f) => f.label === '搜索词')
    const pattern = field('页内查找')
    const url = field('打开网页')
    if (pattern) {
      verb = '页内查找'
      target = [pattern, field('页面')].filter(Boolean).join(' · ')
    } else if (url) {
      verb = '打开网页'
      target = url
    } else if (queries.length) {
      target = queries[0].value
      extraQueries = queries.length - 1
    }
  } else if (kind === '浏览器' && target === '交给系统默认浏览器打开') {
    verb = '系统浏览器'
    target = field('网址') ?? ''
  } else if (kind === '浏览器' && field('网址')) {
    target = [target, field('目标') ?? field('网址')].join(' · ')
  } else if (kind === '项目工具' && field('文件')) {
    target += ` · ${field('文件')}`
  } else if (kind === 'MCP' && field('操作') === '查看参数定义') {
    target += ' · 查看参数定义'
  }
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
  return {
    Icon,
    target,
    verb,
    web,
    extraQueries,
    fields,
    failed,
    declined,
    duration,
    completed,
    status
  }
}

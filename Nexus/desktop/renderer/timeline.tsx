import { BranchButtons } from './branch-dialog'
import { memo, useId, useMemo, useState } from 'react'
import {
  Check,
  ChevronRight,
  CircleAlert,
  Command,
  FileDiff,
  FileText,
  Pencil,
  Globe,
  ListChecks,
  Loader2,
  Search,
  ShieldCheck,
  Terminal,
  Wrench
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ReviewTarget } from '../../protocol/edits'
import type { Snapshot } from '../../protocol'
import { mergeSessionDeltas } from './search-snapshot'
import { CopyText, ResponseText } from './response-text'

type Entry = Snapshot['events'][number]
type Trace = { type: 'trace'; sequence: number; runId: string; items: Entry[] }
const icons = new Map([
  ['读取', FileText],
  ['读取文件', FileText],
  ['执行命令', Terminal],
  ['搜索', Search],
  ['列出文件', ListChecks],
  ['执行计划', ListChecks],
  ['文件变更', FileDiff],
  ['网页搜索', Globe],
  ['MCP', Wrench]
])
const traces = new Set(['tool', 'approval', 'edit', 'decision'])

function transcript(events: Entry[]) {
  const rows: (Entry | Trace)[] = []
  const changes = new Set<string>()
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
    if (traces.has(type)) {
      const row = rows.at(-1)
      if (
        row?.type === 'trace' &&
        row.runId === runId &&
        !(type === 'tool' && icons.has(title(entry).split(' · ', 1)[0]))
      ) {
        row.items.push(entry)
      } else {
        rows.push({ type: 'trace', sequence, runId, items: [entry] })
      }
    } else {
      rows.push(entry)
    }
  }
  return { rows, changes, replies }
}

function title(entry: Entry) {
  return entry.text.split('\n', 1)[0]
}

function traceDetails(items: Entry[]) {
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

function traceSummary(items: Entry[]) {
  const heads = items.filter((e) => e.type === 'tool' && icons.has(title(e).split(' · ', 1)[0]))
  const first = heads[0] ?? items[0]
  const label = title(first).replace(
    /^(执行命令 · )(?:\/bin\/|\/usr\/bin\/)?(?:zsh|bash|sh) -l?c '([^']+)'$/,
    '$1$2'
  )
  const verb = label.split(' · ', 1)[0]
  const status = items.findLast(
    (e) => e.type === 'tool' && /^(?:完成|失败|已拒绝|结束)(?: · |$)/.test(title(e))
  )
  const failed = items.some((e) => e.type === 'tool' && /^失败(?: · |$)/.test(title(e)))
  const declined =
    items.some((e) => e.type === 'decision' && e.text.includes('拒绝')) ||
    (!!status && title(status).startsWith('已拒绝'))
  const duration =
    status && heads.length === 1 ? title(status).match(/\d+(?:\.\d+)? (?:m?s)$/)?.[0] : undefined
  const Icon = icons.get(verb) ?? (first.type === 'tool' ? Terminal : ShieldCheck)
  if (heads.length > 1) {
    const onlyReads = heads.every((e) => title(e).startsWith('读取'))
    return {
      Icon: ListChecks,
      label: onlyReads ? `${heads.length} 次读取` : `${heads.length} 次工具调用`,
      failed,
      declined
    }
  }
  return {
    Icon,
    label,
    failed,
    duration,
    declined,
    completed: status && title(status).startsWith('完成')
  }
}

const TraceRow = memo(
  function TraceRow({ items, active }: { items: Entry[]; active: boolean }) {
    const [open, setOpen] = useState(false)
    const id = useId()
    const { Icon, label, failed, duration, declined, completed } = traceSummary(items)
    if (items.length === 1 && label === items[0].text && items[0].type !== 'tool') {
      return (
        <div className="my-2 flex items-center gap-2 px-1 text-xs text-muted-foreground select-text">
          <Icon className="size-3.5 shrink-0" />
          {label}
        </div>
      )
    }
    const details = open ? traceDetails(items) : ''
    return (
      <div className="my-1.5">
        <Button
          variant="ghost-inset"
          size="sm"
          className="h-7 w-full justify-start gap-2 px-1 text-xs font-normal text-muted-foreground"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {active && !failed && !completed && !declined ? (
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
          ) : (
            <Icon className="size-3.5" />
          )}
          <span className="truncate">{label}</span>
          {declined && <span className="shrink-0">已拒绝</span>}
          {failed && <CircleAlert aria-label="执行失败" className="size-3.5 text-destructive" />}
          {completed && !failed && !declined && <Check aria-label="完成" className="size-3.5" />}
          <span className="ml-auto text-2xs tabular-nums">{duration}</span>
          <ChevronRight
            className={`size-3.5 transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}
          />
        </Button>
        <section id={id} hidden={!open} className="mt-1 rounded-lg bg-muted px-3 pt-1 pb-2">
          {open && (
            <>
              <div className="flex items-center justify-between text-2xs text-muted-foreground">
                操作详情
                <CopyText label="复制操作详情" text={details} />
              </div>
              <pre className="max-h-60 overflow-auto font-mono text-xs leading-5 whitespace-pre-wrap break-all select-text">
                {details}
              </pre>
            </>
          )}
        </section>
      </div>
    )
  },
  (a, b) =>
    a.active === b.active &&
    a.items.length === b.items.length &&
    a.items.every((e, i) => e === b.items[i])
)

function Model({ text, live }: { text: string; live: boolean }) {
  const [agent, ...detail] = text.split(' · ')
  return (
    <div className="mt-4 mb-3 flex items-center gap-2 text-xs text-muted-foreground">
      <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-muted">
        {live ? (
          <Loader2
            aria-label="执行中"
            className="size-3.5 animate-spin motion-reduce:animate-none"
          />
        ) : (
          <Command className="size-3.5" />
        )}
      </span>
      <span className="font-medium text-foreground">{agent}</span>
      <span className="truncate">{detail.join(' · ')}</span>
    </div>
  )
}

export const Timeline = memo(function Timeline({
  events,
  review,
  reuse,
  active = false
}: {
  events: Entry[]
  reuse?: (text: string) => void
  review?: (target: ReviewTarget) => void
  active?: boolean
}) {
  const { rows, changes, replies } = useMemo(() => transcript(events), [events])
  return rows.map((row, index) => {
    const { type, sequence, runId } = row
    const live = active && index === rows.length - 1
    if (row.type === 'trace') {
      return <TraceRow key={sequence} items={row.items} active={live} />
    }
    const text = row.text
    if (type === 'user' || type === 'steer') {
      return (
        <div
          key={sequence}
          data-sequence={sequence}
          className="group relative ml-auto mt-6 mb-4 w-fit max-w-[85%] rounded-2xl bg-muted px-4 py-2.5 leading-relaxed whitespace-pre-wrap text-foreground select-text"
        >
          {type === 'steer' && <span className="mr-2 text-xs text-muted-foreground">补充</span>}
          {text}
          <div className="absolute right-0 top-full flex items-center rounded-md bg-background opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            <CopyText text={text} label="复制消息" />
            <BranchButtons event={row} />
            {reuse && (
              <Button
                size="xs"
                variant="ghost-muted"
                title="将文字放回输入框"
                aria-label="重新编辑文字"
                onClick={() => reuse(text.replace(/\n📎 图片 × \d+$/, ''))}
              >
                <Pencil className="size-3.5" />
              </Button>
            )}
          </div>
        </div>
      )
    }
    if (type === 'delta') {
      return (
        <div key={sequence} data-sequence={sequence} className="group my-3">
          <ResponseText text={text} />
          {!live && (
            <div className="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
              <BranchButtons event={row} />
            </div>
          )}
          {live && (
            <span
              aria-label="正在回复"
              className="mt-1 block size-1.5 animate-pulse rounded-full bg-muted-foreground motion-reduce:animate-none"
            />
          )}
        </div>
      )
    }
    if (type === 'notice' && /^(Codex|Claude Code|Antigravity) · /.test(text)) {
      return <Model key={sequence} text={text} live={live} />
    }
    const Icon =
      type === 'change'
        ? FileDiff
        : type === 'done'
          ? Check
          : type === 'error'
            ? CircleAlert
            : Command
    const ended = type === 'done' || type === 'error'
    const reply = ended && replies.get(runId)
    return (
      <div
        key={sequence}
        data-sequence={sequence}
        className={`my-2 flex flex-wrap items-center gap-2 text-xs leading-5 select-text ${type === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
      >
        <Icon className="size-3.5 shrink-0" />
        <span>{text}</span>
        {reply && <CopyText text={reply} label="复制回复" />}
        {review && changes.has(runId) && ended && (
          <Button
            className="ml-auto h-6 gap-1 rounded-md px-2 text-xs"
            size="sm"
            variant="secondary"
            onClick={() => review({ runId })}
          >
            <FileDiff className="size-3" />
            本轮变更
          </Button>
        )}
      </div>
    )
  })
})

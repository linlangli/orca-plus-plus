import { Elapsed, CommandPreview, type Preview } from './command-preview'
import { BranchButtons } from './branch-dialog'
import { memo, useId, useMemo, useState } from 'react'
import { Check, ChevronDown, CircleAlert, Command, FileDiff, Pencil, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ReviewTarget } from '../../protocol/edits'
import {
  type Entry,
  type Trace,
  traceSummary,
  traceDetails,
  title,
  transcript,
  icons
} from './execution-trace'
import { CopyText, ResponseText } from './response-text'

function showLatestOutput(node: HTMLPreElement | null) {
  if (node) {
    node.scrollTop = node.scrollHeight
  }
}

const TraceRow = memo(
  function TraceRow({
    items,
    active,
    preview
  }: {
    items: Entry[]
    active: boolean
    preview?: Preview
  }) {
    const [open, setOpen] = useState(false)
    const id = useId()
    const { Icon, target, verb, failed, duration, declined, completed, status } =
      traceSummary(items)
    const details = open ? traceDetails(items) : ''
    const output =
      open && verb === '执行命令' && status ? status.text.split('\n').slice(1).join('\n') : ''
    const exit = status && title(status).match(/退出码 \S+/)?.[0]
    const running = active && !status && !completed && !declined && verb !== '执行计划'
    return (
      <div>
        <Button
          variant="ghost-inset"
          size="sm"
          className="h-8 w-full justify-start gap-2.5 rounded-none px-3 text-xs font-normal text-muted-foreground"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {running ? (
            <Loader2
              aria-label="执行中"
              className="size-3.5 animate-spin motion-reduce:animate-none"
            />
          ) : (
            <Icon className="size-3.5" />
          )}
          <span className={icons.has(verb) ? 'shrink-0' : 'truncate'}>{verb}</span>
          {target && (
            <span className="truncate font-mono text-chat-code text-foreground">{target}</span>
          )}
          <span className="ml-auto shrink-0 text-2xs tabular-nums">
            {failed && exit ? <span className="mr-2 text-destructive">{exit}</span> : null}
            {running && preview ? <Elapsed elapsed={preview.elapsed} /> : duration}
          </span>
          {declined ? (
            <span>已拒绝</span>
          ) : failed ? (
            <CircleAlert aria-label="执行失败" className="size-3.5 text-destructive" />
          ) : completed ? (
            <Check aria-label="完成" className="size-3.5 text-status-success" />
          ) : null}
          <ChevronDown
            className={`size-3.5 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          />
        </Button>
        {running && preview && <CommandPreview preview={preview} expanded={open} />}
        <section
          id={id}
          hidden={!open}
          className="mx-3 mb-3 rounded-lg border border-border bg-background"
        >
          {open && (
            <>
              <div className="flex items-center gap-2 px-3 py-1 text-xs text-muted-foreground">
                {output ? '命令输出' : '操作详情'}
                {output && exit && <span className="text-2xs">{exit}</span>}
                <div className="ml-auto">
                  <CopyText
                    label={output ? '复制命令输出' : '复制操作详情'}
                    text={output || details}
                  />
                </div>
              </div>
              <pre
                ref={output ? showLatestOutput : undefined}
                className="max-h-60 overflow-auto px-3 pb-2.5 font-mono text-chat-code leading-5 whitespace-pre-wrap break-all select-text"
              >
                {output || details}
              </pre>
              {output && (
                <details className="border-t border-border px-3 text-xs text-muted-foreground">
                  <summary className="cursor-pointer py-2">完整操作记录</summary>
                  <CopyText label="复制操作详情" text={details} />
                  <pre className="max-h-60 overflow-auto pb-2 font-mono leading-5 whitespace-pre-wrap break-all select-text">
                    {details}
                  </pre>
                </details>
              )}
            </>
          )}
        </section>
      </div>
    )
  },
  (a, b) =>
    a.active === b.active &&
    a.preview === b.preview &&
    a.items.length === b.items.length &&
    a.items.every((e, i) => e === b.items[i])
)

function TraceGroup({
  trace,
  active,
  live,
  previews
}: {
  trace: Trace
  active: boolean
  live: boolean
  previews?: Preview[]
}) {
  const [expanded, expand] = useState(false)
  const { steps } = trace
  const earlier =
    !active && steps.length > 4
      ? steps.slice(0, -3).filter((items) => {
          const { completed, failed, declined } = traceSummary(items)
          return completed && !failed && !declined && !!items[0].toolStep
        })
      : []
  const hidden = new Set(earlier)
  return (
    <section aria-label="执行记录" className="my-3 overflow-hidden rounded-lg bg-muted/50">
      {earlier.length > 0 && (
        <Button
          variant="ghost-inset"
          size="sm"
          className="h-8 w-full justify-start px-3 text-xs font-normal text-muted-foreground"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          <ChevronDown className={expanded ? 'rotate-180' : ''} />
          {expanded ? '收起' : '展开'}较早的 {earlier.length} 项已完成操作
        </Button>
      )}
      {steps.map((items, i) =>
        !expanded && hidden.has(items) ? null : (
          <TraceRow
            key={items[0].sequence}
            items={items}
            preview={active ? previews?.find((p) => p.step === items[0].toolStep) : undefined}
            active={items[0].toolPhase === 'started' ? active : live && i === steps.length - 1}
          />
        )
      )}
    </section>
  )
}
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
      <span className="shrink-0 font-medium text-foreground">{agent}</span>
      <span className="truncate">{detail.join(' · ')}</span>
    </div>
  )
}

export const Timeline = memo(function Timeline({
  events,
  review,
  reuse,
  active = false,
  previews
}: {
  events: Entry[]
  reuse?: (text: string) => void
  review?: (target: ReviewTarget) => void
  active?: boolean
  previews?: Preview[]
}) {
  const { rows, changes, replies } = useMemo(() => transcript(events), [events])
  return rows.map((row, index) => {
    const { type, sequence, runId } = row
    const live = active && index === rows.length - 1
    if (row.type === 'trace') {
      return (
        <TraceGroup
          key={sequence}
          trace={row}
          previews={previews}
          live={live}
          active={active && events.at(-1)?.runId === runId}
        />
      )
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
          <ResponseText text={text} live={live} />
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
    if (type === 'notice' && /^(Codex|Claude Code|Antigravity|Gemini CLI) · /.test(text)) {
      return <Model key={sequence} text={text} live={live} />
    }
    const Icon = type === 'done' ? Check : type === 'error' ? CircleAlert : Command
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

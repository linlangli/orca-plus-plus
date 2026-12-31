import { SentImages } from './message-image'
import type { Preview } from './command-preview'
import { TraceGroup } from './trace-group'
import { BranchButtons } from './branch-dialog'
import { memo, useMemo } from 'react'
import { Check, CircleAlert, Command, FileDiff, Pencil, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ReviewTarget } from '../../protocol/edits'
import { type Entry, transcript } from './execution-trace'
import { CopyText, ResponseText } from './response-text'

function Model({ text, live }: { text: string; live: boolean }) {
  const [agent, ...detail] = text.split(' · ')
  return (
    <div className="mt-4 mb-3 flex items-center gap-2 text-2xs text-muted-foreground">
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
  inspect,
  local,
  review,
  reuse,
  active = false,
  previews
}: {
  events: Entry[]
  inspect: () => void
  local: boolean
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
          inspect={inspect}
          previews={previews}
          live={live}
          active={active && events.at(-1)?.runId === runId}
        />
      )
    }
    const text = row.text
    if (type === 'user' || type === 'steer') {
      const attachments = local && type === 'user' && text.match(/\n📎 图片 × ([1-4])$/u)
      const prompt = attachments ? text.slice(0, attachments.index) : text
      return (
        <div
          key={sequence}
          data-sequence={sequence}
          className="group relative ml-auto mt-6 mb-4 w-fit max-w-[85%] rounded-2xl bg-muted px-4 py-2.5 leading-relaxed whitespace-pre-wrap text-foreground select-text"
        >
          {type === 'steer' && <span className="mr-2 text-2xs text-muted-foreground">补充</span>}
          {prompt}
          {attachments && (
            <SentImages sessionId={row.sessionId} runId={runId} count={Number(attachments[1])} />
          )}
          <div className="absolute right-0 top-full flex items-center rounded-md bg-background opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            <CopyText text={text} label="复制消息" />
            <BranchButtons event={row} />
            {reuse && (
              <Button
                size="xs"
                variant="ghost-muted"
                title="将文字放回输入框"
                aria-label="重新编辑文字"
                onClick={() => reuse(prompt)}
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
        className={`my-2 flex flex-wrap items-center gap-2 text-2xs leading-5 select-text ${type === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
      >
        <Icon className="size-3.5 shrink-0" />
        <span>{text}</span>
        {reply && <CopyText text={reply} label="复制回复" />}
        {review && changes.has(runId) && ended && (
          <Button
            className="ml-auto h-6 gap-1 rounded-md px-2 text-2xs"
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

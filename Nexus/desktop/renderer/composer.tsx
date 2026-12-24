import { useRef, type RefObject } from 'react'
import { ArrowUp, CornerDownRight, Clock3, Loader2, ShieldCheck, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Session } from '../../protocol'
import { busy } from './session-state'
import { useCitations } from './citations'
import { MessageQueue } from './message-queue'

type Props = {
  session: Session
  chat: boolean
  local: boolean
  ready: () => boolean
  disabled: boolean
  draft: string
  change: (text: string) => void
  sent: () => void
  input: RefObject<HTMLTextAreaElement | null>
  perform: (task: () => Promise<void>) => Promise<void>
}
const mac = navigator.userAgent.includes('Mac')
const api = window.nexus

export function Composer({
  session,
  chat,
  local,
  ready,
  disabled,
  draft,
  change,
  sent,
  input,
  perform
}: Props) {
  const refs = useCitations()
  const intent = useRef<{ key: string; id: string } | null>(null)
  const { queue, status, runId } = session
  const active = busy(session)
  const enqueue = active || !!queue.items.length
  const steerable = status === 'running' && !!runId
  const typed = !!draft.trim()
  const blocked = disabled || refs.pending || !typed || status === 'stopping'
  function submit(now = false) {
    if (blocked || !ready() || (now && !steerable)) {
      return
    }
    const prompt = draft.trim()
    const citations = refs.items
    const key = JSON.stringify([prompt, citations])
    if (intent.current?.key !== key) {
      intent.current = { key, id: crypto.randomUUID() }
    }
    const { id } = intent.current
    void perform(async () => {
      if (now && runId) {
        await api.deliver(session.id, { kind: 'steer', id, prompt, runId, citations })
      } else if (enqueue && runId) {
        await api.deliver(session.id, {
          kind: 'enqueue',
          id,
          prompt,
          runId,
          citations,
          version: queue.version
        })
      } else {
        await api.send(session.id, prompt, citations, id)
      }
      intent.current = null
      refs.clear()
      change('')
      sent()
    })
  }
  return (
    <>
      <MessageQueue {...{ session, disabled, perform, local }} />
      <section
        {...(disabled ? {} : refs.dropProps)}
        className="composer rounded-2xl border border-border bg-background p-3 shadow-xs"
      >
        {refs.chips}
        {active && typed && (
          <div className="mb-1 flex items-center justify-between gap-1 px-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Clock3 className="size-3" />
              回车排队
            </span>
            {steerable && (
              <Button
                size="sm"
                variant="ghost"
                className="h-6 gap-1 px-1.5 text-xs"
                aria-keyshortcuts={mac ? 'Meta+Enter' : 'Control+Enter'}
                title={mac ? '立即补充 (⌘ Enter)' : '立即补充 (Ctrl Enter)'}
                disabled={blocked}
                onClick={() => submit(true)}
              >
                <CornerDownRight className="size-3.5" />
                立即补充
              </Button>
            )}
          </div>
        )}
        <Textarea
          ref={input}
          aria-label="消息"
          value={draft}
          maxLength={24000}
          readOnly={disabled}
          onChange={(e) => change(e.target.value)}
          className="max-h-40 min-h-14 resize-none border-none px-1 py-0.5 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
          placeholder={enqueue ? '写下下一条消息…' : chat ? '想聊点什么？' : '给 Codex 发送消息…'}
          onKeyDown={(e) => {
            if (
              e.key !== 'Enter' ||
              e.shiftKey ||
              e.altKey ||
              e.nativeEvent.isComposing ||
              e.keyCode === 229
            ) {
              return
            }
            e.preventDefault()
            if (e.repeat) {
              return
            }
            const immediate = mac ? e.metaKey : e.ctrlKey
            if (!immediate || !active || steerable) {
              submit(immediate && active)
            }
          }}
        />
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {refs.button}
          <ShieldCheck className="size-3.5 shrink-0" />
          <span
            className="truncate"
            title={!chat && !session.canEdit ? '此线程未启用受控编辑，请新建项目页签' : undefined}
          >
            {chat ? '独立聊天' : session.canEdit ? '编辑需确认' : '只读 · 按需审批'}
          </span>
          <span className="ml-auto shrink-0 rounded-md bg-muted px-2 py-1 font-medium text-foreground">
            Codex
          </span>
          {active && (
            <Button
              aria-label="停止任务"
              className="rounded-full"
              size="icon-sm"
              variant={typed ? 'secondary' : 'default'}
              disabled={disabled || status === 'stopping'}
              onClick={() => void perform(() => api.stop(String(runId)))}
            >
              {status === 'stopping' ? (
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
              ) : (
                <Square className="size-3 fill-current" />
              )}
            </Button>
          )}
          {(!active || typed) && (
            <Button
              className="rounded-full"
              size="icon-sm"
              aria-label={enqueue ? '加入队列' : '发送'}
              disabled={blocked}
              onClick={() => submit()}
            >
              {enqueue ? <Clock3 /> : <ArrowUp />}
            </Button>
          )}
        </div>
      </section>
    </>
  )
}

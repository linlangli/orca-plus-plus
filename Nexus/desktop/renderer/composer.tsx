import { engine } from '../../protocol/profiles'
import { useImages } from './image-attachments'
import { codexBotId } from '../../protocol/bots'
import { useRef, type RefObject } from 'react'
import { ArrowUp, CornerDownRight, Clock3, Loader2, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Session, Snapshot } from '../../protocol'
import { busy } from './session-state'
import { useCitations } from './citations'
import { AccessPicker } from './access-picker'
import { ModelPicker, useRouting } from './model-picker'
import { QuotaBadge } from './quota-badge'
import { MessageQueue } from './message-queue'

type Props = {
  snapshot: Snapshot
  choose: (id: string) => void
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
  snapshot,
  choose,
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
  const routing = useRouting(session, local)
  const usage = routing.usage
  const secondary = local && routing.route?.current.profile !== 'default'
  const claude = routing.provider === 'anthropic'
  const intent = useRef<{ key: string; id: string } | null>(null)
  const { queue, status, runId } = session
  const active = busy(session)
  const enqueue = active || !!queue.items.length
  const images = useImages(local && !enqueue && !disabled)
  const steerable = !claude && status === 'running' && !!runId
  const typed = !!draft.trim() || !!images.urls.length
  const blocked =
    disabled ||
    images.loading ||
    (enqueue && !!images.urls.length) ||
    (local && !routing.route) ||
    routing.saving ||
    refs.pending ||
    !typed ||
    status === 'stopping'
  function submit(now = false) {
    if (blocked || (!secondary && !ready()) || (now && !steerable)) {
      return
    }
    const prompt = draft.trim() || '请分析这些图片'
    const citations = refs.items
    const key = JSON.stringify([prompt, citations, images.urls])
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
        await api.send(
          session.id,
          prompt,
          citations,
          id,
          images.urls.length ? images.urls : undefined
        )
      }
      intent.current = null
      images.clear()
      refs.clear()
      change('')
      sent()
    })
  }
  return (
    <>
      <MessageQueue {...{ session, disabled, perform, local }} />
      <section
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
          } else if (!disabled) {
            refs.dropProps.onDragOver?.(e)
          }
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files.length) {
            e.preventDefault()
            void images.add(Array.from(e.dataTransfer.files))
          } else if (!disabled) {
            refs.dropProps.onDrop?.(e)
          }
        }}
        className="composer rounded-2xl border border-border bg-background p-3 shadow-xs"
      >
        {images.previews}
        {refs.chips}
        {routing.error && !routing.open && (
          <p role="alert" className="px-1 text-xs text-destructive">
            {routing.error}
          </p>
        )}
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
          onPaste={images.paste}
          aria-label="消息"
          value={draft}
          maxLength={24000}
          readOnly={disabled}
          onChange={(e) => change(e.target.value)}
          className="max-h-40 min-h-14 resize-none border-none px-1 py-0.5 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
          placeholder={
            enqueue
              ? '写下下一条消息…'
              : chat
                ? '发送消息…'
                : claude
                  ? '给 Claude Code 发送消息…'
                  : '给 Codex 发送消息…'
          }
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
          {images.button}
          {refs.button}
          {claude ? (
            <span className="text-xs">仅聊天</span>
          ) : (
            <AccessPicker
              {...{ session, chat, local, routing, snapshot, choose, draft, perform }}
              disabled={disabled || routing.saving || enqueue}
            />
          )}
          <div className="ml-auto min-w-0">
            {local && (
              <ModelPicker
                session={session}
                routing={routing}
                start={(choice) =>
                  perform(async () => {
                    const id = chat
                      ? await api.newChat()
                      : await api.newSession(session.workspaceId)
                    await api.routing(id, { ...choice, fullAccess: false })
                    choose(id)
                  })
                }
              />
            )}
          </div>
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
      <div className="flex items-center gap-2 px-2 pt-2 text-xs text-muted-foreground">
        {local && routing.route && <QuotaBadge usage={usage} />}
        <span className="truncate">
          {session.id === codexBotId ? 'Bot 对话' : chat ? '独立聊天' : session.title}
        </span>
        <span className="ml-auto rounded-md bg-muted px-2 py-0.5">
          ›_　{local ? engine(routing.provider) : '远端主机'}
        </span>
      </div>
    </>
  )
}

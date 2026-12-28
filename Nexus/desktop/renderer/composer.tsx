import { sourceOf } from '../../protocol/profiles'
import { ToolSelection } from './tool-selection'
import { ModelLabel } from './model-label'
import { useImeEnterGestureOwnership } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { ContextUsage } from './context-usage'
import { RouteRecovery } from './route-recovery'
import { BranchContext } from './branch-dialog'

import { useImages } from './image-attachments'
import { codexBotId } from '../../protocol/bots'
import { useContext, useRef, type RefObject } from 'react'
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
  const ime = useImeEnterGestureOwnership()
  const branch = useContext(BranchContext)
  const refs = useCitations()
  const routing = useRouting(session, local)
  const usage = routing.usage
  const secondary = local && routing.route?.current.profile !== 'default'
  const canSteer = session.canSteer
  const intent = useRef<{ key: string; id: string } | null>(null)
  const { queue, status, runId } = session
  const active = busy(session)
  const enqueue = active || !!queue.items.length
  const images = useImages(
    local && !disabled,
    `images.${snapshot.hostId}.${session.id}`,
    change,
    draft
  )
  const steerable = !images.urls.length && canSteer && status === 'running' && !!runId
  const typed = !!draft.trim() || !!images.urls.length
  const incompatible = !!images.urls.length && routing.agent === 'Gemini CLI'
  const blocked =
    incompatible ||
    disabled ||
    images.loading ||
    (local && !routing.provider) ||
    (!local && session.remote?.unavailable) ||
    routing.saving ||
    refs.pending ||
    !typed ||
    draft.trim().length > 24000 ||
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
          images: images.urls.length ? images.urls : undefined,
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
      {local && routing.route?.inherited && !session.sources.length && !session.runId && (
        <details className="mb-1 text-xs text-muted-foreground">
          <summary className="cursor-pointer">首条消息将携带历史 · 查看内容</summary>
          <pre className="max-h-32 overflow-auto whitespace-pre-wrap select-text">
            {routing.route.inherited}
          </pre>
        </details>
      )}
      {!active && local && <RouteRecovery session={session} routing={routing} />}
      <MessageQueue key={session.id} {...{ session, disabled, perform, local }} />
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
        {incompatible && (
          <p role="alert" className="px-2 pb-1 text-xs text-muted-foreground">
            Gemini CLI 仅支持文字。请移除图片或切换模型，草稿已保留。
          </p>
        )}
        {draft.trim().length > 24000 && (
          <p role="alert" className="text-xs text-destructive">
            消息超过 24,000 字符，请拆分后发送。
          </p>
        )}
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
          onCompositionStart={() => ime.setComposing(true)}
          onCompositionEnd={() => ime.setComposing(false)}
          onBlur={ime.reset}
          aria-label="消息"
          value={draft}
          maxLength={24000}
          readOnly={disabled}
          onChange={(e) => change(e.target.value)}
          className="field-sizing-content max-h-40 min-h-14 resize-none border-none px-1 py-0.5 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
          placeholder={
            enqueue
              ? '写下下一条消息…'
              : chat
                ? '发送消息…'
                : `给 ${local ? (routing.provider ? routing.agent : '未选择') : (session.remote?.agent ?? '远端主机')} 发送消息…`
          }
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.altKey || ime.ownsKeyDown(e)) {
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
          {local && (
            <ToolSelection
              key={session.id}
              session={session.id}
              limited={
                routing.route?.current.readOnly ||
                !['Codex', 'Claude Code'].includes(routing.agent ?? '')
              }
              insert={(name) => {
                change(`/${name} ${draft.replace(/^\/\S+\s*/, '')}`)
                input.current?.focus()
              }}
            />
          )}
          <AccessPicker
            {...{ session, chat, local, routing, snapshot, choose, draft, perform }}
            disabled={disabled || routing.saving || enqueue}
          />
          <div className="@container ml-auto min-w-0 max-w-full flex-1 text-right">
            {!local && session.remote && (
              <div
                className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-xs"
                title={`${snapshot.hostName} · 请在执行主机上调整`}
              >
                {session.nextRoute && <span className="shrink-0 text-muted-foreground">下条</span>}
                <ModelLabel
                  name={session.remote.unavailable ? '账户不可用' : session.remote.account}
                  model={session.remote.model}
                  effort={session.remote.level}
                />
              </div>
            )}
            {local && <ModelPicker session={session} routing={routing} />}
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
      <div className="flex flex-wrap items-center gap-1 px-2 pt-2 text-xs text-muted-foreground">
        {local && routing.provider && usage?.status !== 'external' && (
          <QuotaBadge
            stale={routing.stale.includes(sourceOf(routing.route?.current.profile ?? 'default'))}
            usage={usage}
          />
        )}
        <ContextUsage
          {...{ session, snapshot }}
          usage={local ? routing.route?.thread?.usage : session.remote?.thread?.usage}
        />
        {branch && session.runId && !active && (
          <Button
            variant="ghost-muted"
            size="xs"
            title="保留原会话，使用摘要开始新会话"
            onClick={() => branch({ action: 'compact' })}
          >
            压缩上下文
          </Button>
        )}
        <span className="truncate">
          {session.roleName
            ? `Bot · ${session.roleName}`
            : session.id === codexBotId || session.botAvatar !== undefined
              ? 'Bot 对话'
              : chat
                ? '独立聊天'
                : session.title}
        </span>
        <span className="ml-auto rounded-md bg-muted px-2 py-0.5">
          ›_　
          {local
            ? routing.provider
              ? routing.agent
              : '未选择'
            : (session.remote?.agent ?? '远端主机')}
        </span>
      </div>
    </>
  )
}

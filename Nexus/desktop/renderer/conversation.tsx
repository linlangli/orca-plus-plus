import { ImageWorkspace } from './message-image'
import { useConversationScroll } from './conversation-scroll'
import { sessionEvents } from './event-pages'
import { useDraftReceiver } from './tool-draft'
import { BranchContext, BranchDialog, type Branch } from './branch-dialog'
import { BotPicture } from './bot-picture'
import { codexBotId } from '../../protocol/bots'
import { lazy, Suspense, useCallback, useState, useEffect, useRef } from 'react'
import { LoaderCircle, Combine, MessageSquare, GitBranch, ArrowDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Composer } from './composer'
import type { Snapshot, Session } from '../../protocol'
import { explain } from './session-state'
import { Approval, Recovery } from './run-actions'
import type { ReviewTarget } from '../../protocol/edits'
import { Timeline } from './timeline'

const api = window.nexus
const EditDialog = lazy(async () => ({ default: (await import('./edit-dialog')).EditDialog }))

export function Conversation({
  primary = false,
  snapshot,
  session,
  online,
  local,
  ready,
  jump,
  choose,
  refresh
}: {
  primary?: boolean
  snapshot: Snapshot
  session: Session
  online: boolean
  local: boolean
  ready: () => boolean
  jump?: { id: string; sequence: number }
  choose: (id: string, sequence?: number) => void
  refresh: () => void
}) {
  const [branch, setBranch] = useState<Branch>()
  const key = `draft.${snapshot.hostId}.${session.id}`
  const [draft, setDraft] = useState(() => localStorage.getItem(key) ?? '')
  const [selection, setSelection] = useState<{ target: ReviewTarget; after: number }>()
  const target = selection?.target
  const review = useCallback(
    (target: ReviewTarget) => setSelection({ target, after: snapshot.eventCursor }),
    [snapshot.eventCursor]
  )
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (!jump) {
      input.current?.focus({ preventScroll: true })
    }
  }, [jump])
  const [pending, setPending] = useState(false)
  const failedKey = `send-error.${snapshot.hostId}.${session.id}`
  const [error, setError] = useState(() => localStorage.getItem(failedKey) ?? '')
  useEffect(() => {
    localStorage.removeItem(failedKey)
  }, [failedKey])
  const events = sessionEvents(snapshot.events, session.id)
  const workspace = snapshot.workspaces.find((w) => w.id === session.workspaceId)
  const chat = workspace?.kind === 'chat'
  const bot = session.id === codexBotId || session.botAvatar !== undefined
  const position = `scroll.${snapshot.hostId}.${session.id}`
  const { scroll, content, scrolled, latest, inspect, visible, previous, next, showPage } =
    useConversationScroll(position, snapshot.hasMore, events, jump)
  useDraftReceiver(primary, (value) => {
    if (pending || !online) {
      return '暂不可插入'
    }
    const next = draft ? `${draft}\n\n${value}` : value
    if (next.length > 24000) {
      return '内容过长'
    }
    change(next)
    input.current?.focus()
    return '已加入草稿'
  })
  function change(text: string) {
    setDraft(text)
    if (text) {
      try {
        localStorage.setItem(key, text)
      } catch {
        setError('草稿无法保存到本机，请先发送或复制内容再切换会话。')
      }
    } else {
      localStorage.removeItem(key)
    }
  }
  async function perform(action: () => Promise<void>) {
    if (pending || !online) {
      return
    }
    setPending(true)
    setError('')
    try {
      await action()
      refresh()
    } catch (reason) {
      setError(explain(reason))
      refresh()
    } finally {
      setPending(false)
    }
  }
  return (
    <BranchContext.Provider
      value={local && online && !pending && !snapshot.hasMore ? setBranch : undefined}
    >
      {branch && (
        <BranchDialog
          {...{ session, snapshot, branch, refresh, choose }}
          close={() => setBranch(undefined)}
        />
      )}
      <div ref={scroll} className="min-h-0 flex-1 overflow-auto">
        <div
          ref={content}
          className="mx-auto flex min-h-full max-w-3xl flex-col px-7 pb-6 text-xs wrap-anywhere"
        >
          {session.sources.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
              <Combine className="mr-1 size-3.5" />
              {session.sources.some((s) => s.summary) ? '合并摘要' : '合并来源'}
              {session.sources.map((source) => (
                <Button
                  key={source.id}
                  variant="secondary"
                  size="sm"
                  className="h-6 max-w-44 rounded-md px-2 text-xs font-normal"
                  title={`${source.title} · 截至 #${source.sequence}`}
                  onClick={() => choose(source.id, source.sequence)}
                >
                  <span className="truncate">{source.title}</span>
                  <span className="text-2xs text-muted-foreground">#{source.sequence}</span>
                </Button>
              ))}
            </div>
          )}
          {events.length ? (
            <div>
              {previous !== undefined && (
                <Button
                  variant="ghost-muted"
                  size="sm"
                  className="mx-auto mt-3 flex text-xs"
                  disabled={snapshot.hasMore}
                  onClick={() => showPage(previous)}
                >
                  加载更早的对话
                </Button>
              )}
              <ImageWorkspace.Provider value={session.workspaceId}>
                <Timeline
                  inspect={inspect}
                  local={local}
                  reuse={
                    draft || pending
                      ? undefined
                      : (text) => {
                          change(text)
                          input.current?.focus()
                        }
                  }
                  active={
                    next === undefined &&
                    session.status === 'running' &&
                    session.runId === events.at(-1)?.runId
                  }
                  previews={session.previews}
                  events={visible}
                  review={local ? review : undefined}
                />
              </ImageWorkspace.Provider>
              {next !== undefined && (
                <Button
                  variant="ghost-muted"
                  size="sm"
                  className="mx-auto my-3 flex text-xs"
                  onClick={() => showPage(next)}
                >
                  加载后续对话
                </Button>
              )}
              {next === undefined &&
                session.status === 'running' &&
                events.at(-1)?.type === 'user' && (
                  <div
                    role="status"
                    className="flex items-center gap-2 py-2 text-2xs text-muted-foreground"
                  >
                    <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" />
                    正在连接…
                  </div>
                )}
              {next === undefined && (
                <Recovery
                  session={session}
                  events={events}
                  disabled={!!draft || pending || snapshot.hasMore}
                  restore={(text) => {
                    change(text)
                    input.current?.focus()
                  }}
                />
              )}
            </div>
          ) : (
            <div className="m-auto flex flex-col items-center gap-2 text-center">
              <div className="mb-1 rounded-2xl bg-muted p-3">
                {bot ? (
                  <BotPicture session={session} large />
                ) : chat ? (
                  <MessageSquare className="size-6" />
                ) : (
                  <GitBranch className="size-6" />
                )}
              </div>
              <h2 className="text-lg font-semibold tracking-tight">
                {chat || session.sources.length ? session.title : workspace?.name}
              </h2>
              <span className="text-xs text-muted-foreground">
                {bot
                  ? 'Bot 专属对话'
                  : chat
                    ? '独立聊天，不关联项目。'
                    : session.sources.length
                      ? '发送后带入所选历史，原会话保持独立。'
                      : '新会话会共享工作目录，保留独立上下文。'}
              </span>
            </div>
          )}
        </div>
      </div>
      <div className="relative mx-auto w-full max-w-3xl px-5 pb-3 pt-1 xl:px-8">
        {scrolled && (
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="回到最新消息"
            onClick={latest}
            className="absolute -top-10 left-1/2 z-10 -translate-x-1/2 rounded-full bg-background"
          >
            <ArrowDown />
          </Button>
        )}
        <div className="-mx-1 max-h-[75vh] overflow-y-auto p-1">
          {error && (
            <p className="mb-2 text-xs text-destructive" role="alert">
              {error}
            </p>
          )}
          <Approval
            key={session.approvalId}
            session={session}
            hostName={snapshot.hostName}
            local={local}
            disabled={!online || pending}
            review={review}
            decide={(id, allow) => void perform(() => api.decide(id, allow))}
          />
          {selection && target && (
            <Suspense fallback={null}>
              <EditDialog
                target={target}
                resolvedBy={
                  target.approvalId && target.approvalId !== session.approvalId
                    ? (events.find(
                        (e) =>
                          e.runId === target.runId &&
                          e.type === 'decision' &&
                          e.sequence > selection.after
                      )?.text ?? '审批已处理或已过期')
                    : undefined
                }
                remote={local ? undefined : snapshot.hostName}
                title={`${workspace?.name ?? ''} / ${session.title}`}
                refresh={refresh}
                onClose={() => setSelection(undefined)}
              />
            </Suspense>
          )}
          <Composer
            {...{ session, chat, local, ready, draft, change, input, perform, snapshot, choose }}
            disabled={!online || pending}
            sent={latest}
          />
        </div>
      </div>
    </BranchContext.Provider>
  )
}

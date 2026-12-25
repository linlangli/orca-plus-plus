import { useDraftReceiver } from './tool-draft'
import { BranchContext, BranchDialog, type Branch } from './branch-dialog'
import { BotPicture } from './bot-picture'
import { codexBotId } from '../../protocol/bots'
import {
  lazy,
  Suspense,
  useCallback,
  useState,
  useMemo,
  useEffect,
  useRef,
  useLayoutEffect
} from 'react'
import { LoaderCircle, Combine, MessageSquare, Layers, ArrowDown } from 'lucide-react'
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
  const scroll = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const [scrolled, setScrolled] = useState(false)
  const events = useMemo(
    () => snapshot.events.filter((e) => e.sessionId === session.id),
    [session.id, snapshot.events]
  )
  const workspace = snapshot.workspaces.find((w) => w.id === session.workspaceId)
  const chat = workspace?.kind === 'chat'
  const bot = session.id === codexBotId || session.botAvatar !== undefined
  const position = `scroll.${snapshot.hostId}.${session.id}`
  useLayoutEffect(() => {
    const el = scroll.current
    const saved = localStorage.getItem(position)
    if (!el || saved === null || snapshot.hasMore) {
      return
    }
    el.scrollTop = Number(saved)
    follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64
    setScrolled(!follow.current)
  }, [position, snapshot.hasMore])
  useLayoutEffect(() => {
    if (!jump) {
      return
    }
    const node = scroll.current?.querySelector<HTMLElement>(`[data-sequence="${jump.sequence}"]`)
    if (node) {
      follow.current = false
      node.scrollIntoView({ block: 'center' })
      node.classList.add('located')
      return () => node.classList.remove('located')
    }
  }, [jump])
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
  useEffect(() => {
    if (follow.current && scroll.current) {
      scroll.current.scrollTop = scroll.current.scrollHeight
    }
  }, [events.length, session.status])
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
  function latest() {
    follow.current = true
    setScrolled(false)
    if (scroll.current) {
      scroll.current.scrollTop = scroll.current.scrollHeight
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
      <div
        ref={scroll}
        className="min-h-0 flex-1 overflow-auto"
        onScroll={(e) => {
          const el = e.currentTarget
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64
          setScrolled(!follow.current)
          if (snapshot.hasMore) {
            return
          }
          if (follow.current) {
            localStorage.removeItem(position)
          } else {
            try {
              localStorage.setItem(position, String(el.scrollTop))
            } catch {
              // Scroll restoration is optional when draft storage is full.
            }
          }
        }}
      >
        <div className="mx-auto flex min-h-full max-w-3xl flex-col px-7 pb-6 text-sm wrap-anywhere">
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
              <Timeline
                reuse={
                  draft || pending
                    ? undefined
                    : (text) => {
                        change(text)
                        input.current?.focus()
                      }
                }
                active={session.status === 'running'}
                events={events}
                review={local ? review : undefined}
              />
              {session.status === 'running' && events.at(-1)?.type === 'user' && (
                <div
                  role="status"
                  className="flex items-center gap-2 py-2 text-xs text-muted-foreground"
                >
                  <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" />
                  正在连接…
                </div>
              )}
              <Recovery
                session={session}
                events={events}
                disabled={!!draft || pending || snapshot.hasMore}
                restore={(text) => {
                  change(text)
                  input.current?.focus()
                }}
              />
            </div>
          ) : (
            <div className="m-auto flex flex-col items-center gap-2 text-center">
              <div className="mb-1 rounded-2xl bg-muted p-3">
                {bot ? (
                  <BotPicture session={session} large />
                ) : chat ? (
                  <MessageSquare className="size-6" />
                ) : (
                  <Layers className="size-6" />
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

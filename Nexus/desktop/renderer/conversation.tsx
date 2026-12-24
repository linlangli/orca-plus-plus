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
import {
  ArrowUp,
  Combine,
  MessageSquare,
  Layers,
  LoaderCircle,
  ShieldCheck,
  Square
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Snapshot, Session } from '../../protocol'
import { busy, explain } from './session-state'
import { Approval, Recovery } from './run-actions'
import type { ReviewTarget } from '../../protocol/edits'
import { Timeline } from './timeline'

const api = window.nexus
const EditDialog = lazy(async () => ({ default: (await import('./edit-dialog')).EditDialog }))

export function Conversation({
  snapshot,
  session,
  online,
  local,
  ready,
  jump,
  choose,
  refresh
}: {
  snapshot: Snapshot
  session: Session
  online: boolean
  local: boolean
  ready: () => boolean
  jump?: { id: string; sequence: number }
  choose: (id: string, sequence?: number) => void
  refresh: () => void
}) {
  const key = `draft.${snapshot.hostId}.${session.id}`
  const [draft, setDraft] = useState(() => localStorage.getItem(key) ?? '')
  const [target, setTarget] = useState<ReviewTarget>()
  const review = useCallback((t: ReviewTarget) => setTarget(t), [])
  const input = useRef<HTMLTextAreaElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const events = useMemo(
    () => snapshot.events.filter((e) => e.sessionId === session.id),
    [session.id, snapshot.events]
  )
  const workspace = snapshot.workspaces.find((w) => w.id === session.workspaceId)
  const chat = workspace?.kind === 'chat'
  const position = `scroll.${snapshot.hostId}.${session.id}`
  useLayoutEffect(() => {
    const el = scroll.current
    const saved = localStorage.getItem(position)
    if (!el || saved === null || snapshot.hasMore) {
      return
    }
    el.scrollTop = Number(saved)
    follow.current = false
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
  const active = busy(session)
  function change(text: string) {
    setDraft(text)
    if (text) {
      localStorage.setItem(key, text)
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
    } finally {
      setPending(false)
    }
  }
  function submit() {
    if (active || !draft.trim() || !ready()) {
      return
    }
    void perform(async () => {
      await api.send(session.id, draft)
      change('')
      follow.current = true
    })
  }
  return (
    <>
      <div
        ref={scroll}
        className="min-h-0 flex-1 overflow-auto"
        onScroll={(e) => {
          const el = e.currentTarget
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64
          if (snapshot.hasMore) {
            return
          }
          if (follow.current) {
            localStorage.removeItem(position)
          } else {
            localStorage.setItem(position, String(el.scrollTop))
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
              <Timeline events={events} review={local ? review : undefined} />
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
                {chat ? <MessageSquare className="size-6" /> : <Layers className="size-6" />}
              </div>
              <h2 className="text-lg font-semibold tracking-tight">
                {chat || session.sources.length ? session.title : workspace?.name}
              </h2>
              <span className="text-xs text-muted-foreground">
                {chat
                  ? '独立聊天，不关联项目。'
                  : session.sources.length
                    ? '发送后带入所选历史，原会话保持独立。'
                    : '新会话会共享工作目录，保留独立上下文。'}
              </span>
            </div>
          )}
        </div>
      </div>
      <div className="mx-auto w-full max-w-3xl px-7 pb-6">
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
        {target && (
          <Suspense fallback={null}>
            <EditDialog
              target={target}
              title={session.title}
              refresh={refresh}
              onClose={() => setTarget(undefined)}
            />
          </Suspense>
        )}
        <section className="composer rounded-2xl border border-border bg-background p-3 shadow-sm">
          <Textarea
            ref={input}
            aria-label="消息"
            value={draft}
            maxLength={24000}
            disabled={pending}
            onChange={(e) => change(e.target.value)}
            className="max-h-44 min-h-16 resize-none border-none px-1 py-0.5 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
            placeholder={active ? '可以先写下一条消息…' : '给 Codex 发送消息…'}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229
              ) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="ml-1 size-3.5" />
            <span
              title={
                local && !chat && !session.canEdit
                  ? '此线程未启用受控编辑，请新建项目页签'
                  : undefined
              }
            >
              {chat ? '独立聊天' : local && session.canEdit ? '编辑需确认' : '只读 · 按需审批'}
            </span>
            {active && (
              <span className="flex items-center gap-1">
                <LoaderCircle className="size-3 animate-spin" />
                {session.status === 'approval'
                  ? '等待审批'
                  : session.status === 'stopping'
                    ? '正在停止'
                    : '执行中'}
              </span>
            )}
            <span className="ml-auto rounded-md bg-muted px-2 py-1 font-medium text-foreground">
              Codex
            </span>
            <Button
              className="rounded-full"
              size="icon-sm"
              aria-label={active ? '停止任务' : '发送'}
              disabled={
                !online || pending || session.status === 'stopping' || (!active && !draft.trim())
              }
              onClick={() =>
                active ? void perform(() => api.stop(String(session.runId))) : submit()
              }
            >
              {active ? <Square className="size-3 fill-current" /> : <ArrowUp />}
            </Button>
          </div>
        </section>
      </div>
    </>
  )
}

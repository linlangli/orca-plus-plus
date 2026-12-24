import { useState, useEffect, useRef } from 'react'
import {
  ArrowUp,
  Check,
  CircleAlert,
  Command,
  Layers,
  LoaderCircle,
  ShieldCheck,
  Square,
  Terminal
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Snapshot, Session } from '../../protocol'
import { busy, explain } from './session-state'

const api = window.nexus

function Timeline({ events }: { events: Snapshot['events'] }) {
  const rows: Snapshot['events'] = []
  for (const event of events) {
    const last = rows.at(-1)
    if (event.type === 'delta' && last?.type === 'delta' && last.runId === event.runId) {
      last.text += event.text
    } else {
      rows.push({ ...event })
    }
  }
  return rows.map(({ type, text, sequence }) => {
    if (type === 'user') {
      return (
        <div
          key={sequence}
          className="ml-auto mt-7 mb-5 w-fit max-w-[85%] rounded-2xl bg-muted px-4 py-2.5 whitespace-pre-wrap text-foreground select-text"
        >
          {text}
        </div>
      )
    }
    if (type === 'delta') {
      return (
        <p key={sequence} className="my-3 leading-6 whitespace-pre-wrap select-text">
          {text}
        </p>
      )
    }
    const Icon =
      type === 'tool'
        ? Terminal
        : type === 'done'
          ? Check
          : type === 'error'
            ? CircleAlert
            : type === 'notice'
              ? Command
              : ShieldCheck
    return (
      <div
        key={sequence}
        className={`my-2 flex items-start gap-2 text-xs leading-5 ${type === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
      >
        <Icon className="mt-1 size-3 shrink-0" />
        {type === 'tool' || type === 'approval' ? (
          <details className="min-w-0">
            <summary className="truncate hover:text-foreground">{text.split('\n')[0]}</summary>
            <pre className="mt-2 whitespace-pre-wrap break-all select-text">{text}</pre>
          </details>
        ) : (
          <span>{text}</span>
        )}
      </div>
    )
  })
}

export function Conversation({
  snapshot,
  session,
  online,
  refresh
}: {
  snapshot: Snapshot
  session: Session
  online: boolean
  refresh: () => void
}) {
  const key = `draft.${snapshot.hostId}.${session.id}`
  const [draft, setDraft] = useState(() => localStorage.getItem(key) ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const events = snapshot.events.filter((e) => e.sessionId === session.id)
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
    if (active || !draft.trim()) {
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
        }}
      >
        <div className="mx-auto flex min-h-full max-w-3xl flex-col px-7 pb-6 text-sm wrap-anywhere">
          {events.length ? (
            <div>
              <Timeline events={events} />
            </div>
          ) : (
            <div className="m-auto flex flex-col items-center gap-2 text-center">
              <div className="mb-1 rounded-2xl bg-muted p-3">
                <Layers className="size-6" />
              </div>
              <h2 className="text-lg font-semibold tracking-tight">
                {snapshot.workspaces.find((w) => w.id === session.workspaceId)?.name}
              </h2>
              <span className="text-xs text-muted-foreground">
                新会话会共享工作目录，保留独立上下文。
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
        {session.approvalId && session.approvalText && (
          <section className="mb-3 rounded-xl bg-muted p-4 text-sm">
            <strong className="flex items-center gap-2">
              <ShieldCheck className="size-4" />
              等待你的确认 · {snapshot.hostName}
            </strong>
            <pre className="my-3 max-h-40 overflow-auto font-mono text-xs leading-5 whitespace-pre-wrap break-all">
              {session.approvalText}
            </pre>
            <div className="flex justify-end gap-2">
              {[false, true].map((allow) => (
                <Button
                  key={String(allow)}
                  size="sm"
                  variant={allow ? 'default' : 'outline'}
                  disabled={!online || pending}
                  onClick={() => void perform(() => api.decide(String(session.approvalId), allow))}
                >
                  {allow ? '允许一次' : '拒绝'}
                </Button>
              ))}
            </div>
          </section>
        )}
        <section className="composer rounded-2xl border border-border bg-background p-3 shadow-sm">
          <Textarea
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
            <span>只读 · 按需审批</span>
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

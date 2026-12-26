import { BranchDialog } from './branch-dialog'
import { sideChatForkPoint } from './side-chat-fork'
import { useMemo, useState } from 'react'
import { ArrowUpLeft, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CitationProvider } from './citations'
import { Conversation } from './conversation'
import { IconButton } from './workbench-controls'
import { explain } from './session-state'
import type { Snapshot } from '../../protocol'

type Props = {
  current?: string
  workspace?: string
  storageKey: string
  snapshot: Snapshot
  online: boolean
  local: boolean
  ready: () => boolean
  refresh: () => void
  move: (id: string) => void
}
export function SideChat({
  current,
  workspace,
  storageKey,
  snapshot,
  online,
  local,
  ready,
  refresh,
  move
}: Props) {
  const [id, select] = useState(() => localStorage.getItem(storageKey))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const source = !workspace && local ? snapshot.sessions.find((s) => s.id === current) : undefined
  const point = useMemo(
    () => source && sideChatForkPoint(snapshot.events, source.id),
    [snapshot.events, source]
  )
  const [fork, setFork] = useState<typeof point>()
  function show(id: string) {
    localStorage.setItem(storageKey, id)
    select(id)
  }
  const session = snapshot.sessions.find(
    (s) =>
      s.id === id &&
      s.id !== current &&
      (workspace
        ? s.workspaceId === workspace
        : snapshot.workspaces.some((w) => w.id === s.workspaceId && w.kind === 'chat'))
  )
  async function create() {
    if (pending) {
      return
    }
    setPending(true)
    setError('')
    try {
      const next = workspace
        ? await window.nexus.newSession(workspace)
        : await window.nexus.newChat()
      show(next)
      refresh()
    } catch (reason) {
      setError(explain(reason))
    } finally {
      setPending(false)
    }
  }
  return (
    <section className="side-chat flex min-h-0 flex-1 flex-col" aria-label="右栏聊天">
      {workspace && (
        <select
          className="mx-2 my-1 rounded-lg bg-muted px-2 py-1.5 text-xs"
          aria-label="选择并排会话"
          value={session?.id ?? ''}
          onChange={(e) => {
            localStorage.setItem(storageKey, e.target.value)
            select(e.target.value)
          }}
        >
          <option value="" disabled>
            选择同一工作树中的会话
          </option>
          {snapshot.sessions
            .filter((s) => s.workspaceId === workspace && s.id !== current)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
        </select>
      )}
      {source && point && (
        <Button
          size="sm"
          variant="ghost-muted"
          disabled={!online || pending}
          onClick={() => setFork(point)}
        >
          从主对话最近回复继续
        </Button>
      )}
      {fork && source && fork.sessionId === source.id && (
        <BranchDialog
          branch={{ action: 'side', event: fork }}
          snapshot={snapshot}
          session={source}
          choose={show}
          refresh={refresh}
          close={() => setFork(undefined)}
        />
      )}
      {error && (
        <p role="alert" className="p-3 text-xs text-destructive">
          {error}
        </p>
      )}
      {session ? (
        <>
          <div className="flex items-center gap-1 px-3 py-1 text-xs text-muted-foreground">
            <span className="flex-1 truncate">{session.title}</span>
            <IconButton label="移至主窗口" onClick={() => move(session.id)}>
              <ArrowUpLeft />
            </IconButton>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={pending || !online}
              aria-label={workspace ? '新建并排会话' : '新建临时聊天'}
              onClick={create}
            >
              <Plus />
            </Button>
          </div>
          <CitationProvider
            hostId={snapshot.hostId}
            workspaceId={local ? workspace : undefined}
            sessionId={session.id}
            disabled={!online}
          >
            <Conversation
              key={session.id}
              {...{ session, snapshot, online, local, ready, refresh }}
              choose={move}
            />
          </CitationProvider>
        </>
      ) : (
        <Button
          className="m-auto"
          size="sm"
          variant="secondary"
          disabled={pending || !online}
          onClick={create}
        >
          <Plus />
          {workspace ? '新建并排会话' : '新建临时聊天'}
        </Button>
      )}
    </section>
  )
}

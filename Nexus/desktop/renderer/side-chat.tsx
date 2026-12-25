import { useState } from 'react'
import { ArrowUpLeft, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CitationProvider } from './citations'
import { Conversation } from './conversation'
import { IconButton } from './workbench-controls'
import { explain } from './session-state'
import type { Snapshot } from '../../protocol'

type Props = {
  storageKey: string
  snapshot: Snapshot
  online: boolean
  local: boolean
  ready: () => boolean
  refresh: () => void
  move: (id: string) => void
}
export function SideChat({ storageKey, snapshot, online, local, ready, refresh, move }: Props) {
  const [id, select] = useState(() => localStorage.getItem(storageKey))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const session = snapshot.sessions.find(
    (s) =>
      s.id === id && snapshot.workspaces.some((w) => w.id === s.workspaceId && w.kind === 'chat')
  )
  async function create() {
    if (pending) {
      return
    }
    setPending(true)
    setError('')
    try {
      const next = await window.nexus.newChat()
      localStorage.setItem(storageKey, next)
      select(next)
      refresh()
    } catch (reason) {
      setError(explain(reason))
    } finally {
      setPending(false)
    }
  }
  return (
    <section className="side-chat flex min-h-0 flex-1 flex-col" aria-label="右栏聊天">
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
              aria-label="新建临时聊天"
              onClick={create}
            >
              <Plus />
            </Button>
          </div>
          <CitationProvider disabled>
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
          新建临时聊天
        </Button>
      )}
    </section>
  )
}

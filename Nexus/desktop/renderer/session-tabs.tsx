import { useEffect, useRef, useState } from 'react'
import {
  Users,
  Columns2,
  Pin,
  PinOff,
  Check,
  ChevronDown,
  Combine,
  History,
  Plus,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Session, Snapshot } from '../../protocol'
import { Actions, IconButton, More, renameAction, type Rename } from './workbench-controls'
import { useLibrary } from './project-library'
import { Activity } from './session-activity'

function readList(key: string): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(arr) ? arr.filter((s) => typeof s === 'string') : []
  } catch {
    return []
  }
}

type Props = {
  snapshot: Snapshot
  current: Session
  online: boolean
  choose: (id: string) => void
  empty: boolean
  closeLast: (id: string) => void
  rename: Rename
  merge: (s: Session) => void
  refresh: () => void
  invite?: () => void
  beside: (id: string) => void
  add: () => void
}
export function SessionTabs({
  snapshot,
  current,
  online,
  choose,
  rename,
  merge,
  refresh,
  invite,
  beside,
  add,
  empty,
  closeLast
}: Props) {
  const library = useLibrary(online && invite ? snapshot : undefined, refresh)
  const projectId = snapshot.workspaces.find((w) => w.id === current.workspaceId)?.projectId
  const key = `tabs.${snapshot.hostId}.${current.workspaceId}`
  const [closed, setClosed] = useState(() => readList(`${key}.closed`))
  const [pins, setPins] = useState(() => readList(`${key}.pins`))
  function pin(id: string) {
    const next = fixed.has(id) ? pins.filter((x) => x !== id) : [...pins, id]
    localStorage.setItem(`${key}.pins`, JSON.stringify(next))
    setPins(next)
  }
  const [order, setOrder] = useState(() => readList(`${key}.order`))
  const selected = useRef<HTMLDivElement>(null)
  const fixed = new Set(pins)
  const hidden = new Set(closed)
  const sessions = snapshot.sessions.filter((s) => s.workspaceId === current.workspaceId)
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const tabs = Array.from(new Set([...order, ...byId.keys()]))
    .flatMap((id) => {
      const s = byId.get(id)
      return s && (!hidden.has(id) || (!empty && id === current.id)) ? [s] : []
    })
    .sort((a, b) => Number(fixed.has(b.id)) - Number(fixed.has(a.id)))
  useEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (!empty && closed.includes(current.id)) {
      const list = closed.filter((id) => id !== current.id)
      localStorage.setItem(`${key}.closed`, JSON.stringify(list))
      setClosed(list)
    }
  }, [current.id, key, closed, empty])

  function close(tab: Session) {
    const next = [...closed, tab.id]
    localStorage.setItem(`${key}.closed`, JSON.stringify(next))
    setClosed(next)
    if (tabs.length === 1) {
      closeLast(tab.id)
    } else if (current.id === tab.id) {
      const i = tabs.indexOf(tab)
      choose((tabs[i + 1] ?? tabs[i - 1]).id)
    }
  }

  function hide(group: Session[], keep: Session) {
    const next = [...new Set([...closed, ...group.map((s) => s.id)])]
    localStorage.setItem(`${key}.closed`, JSON.stringify(next))
    setClosed(next)
    if (next.includes(current.id)) {
      choose(keep.id)
    }
  }
  function reorder(id: string, target: string) {
    if (fixed.has(id) !== fixed.has(target)) {
      return
    }
    const ids = tabs.map((s) => s.id)
    const start = ids.indexOf(id)
    const end = ids.indexOf(target)
    if (start === -1 || end === -1 || start === end) {
      return
    }
    ids.splice(start, 1)
    ids.splice(end, 0, id)
    setOrder(ids)
    localStorage.setItem(`${key}.order`, JSON.stringify(ids))
  }
  const free = tabs.filter((t) => !fixed.has(t.id))
  const firstFree = tabs.length - free.length
  const canMerge = online && !snapshot.hasMore && sessions.length > 1
  return (
    <>
      {library.dialog}
      <div className="flex min-w-0 gap-1 overflow-x-auto">
        {tabs.map((tab, index) => {
          const active = tab.id === current.id
          const pinned = fixed.has(tab.id)
          const offset = index - firstFree
          return (
            <Actions
              key={tab.id}
              actions={[
                { label: '新建会话', icon: <Plus />, run: add, disabled: !online },
                {
                  label: pinned ? '取消固定' : '固定页签',
                  icon: pinned ? <PinOff /> : <Pin />,
                  run: () => pin(tab.id)
                },
                {
                  label: '在右侧打开',
                  icon: <Columns2 />,
                  disabled: tabs.length < 2 && active,
                  run: () => {
                    if (active) {
                      const other = tabs.find((t) => t !== tab)
                      if (other) {
                        choose(other.id)
                      }
                    }
                    beside(tab.id)
                  }
                },
                ...(invite
                  ? [
                      {
                        label: '交给 Bot 评审',
                        icon: <Users />,
                        disabled: !online,
                        run: () => {
                          choose(tab.id)
                          invite()
                        }
                      }
                    ]
                  : []),
                renameAction(rename, 'session', tab.id, tab.title),
                ...(projectId ? library.session(projectId, tab.id) : []),
                {
                  label: '合并会话',
                  icon: <Combine />,
                  run: () => merge(tab),
                  disabled: !canMerge
                },
                {
                  label: '关闭其他页签',
                  icon: <X />,
                  run: () =>
                    hide(
                      free.filter((t) => t !== tab),
                      tab
                    ),
                  disabled: free.length <= (pinned ? 0 : 1)
                },
                {
                  label: '关闭左侧页签',
                  icon: <X />,
                  run: () => hide(free.slice(0, offset), tab),
                  disabled: offset <= 0
                },
                {
                  label: '关闭右侧页签',
                  icon: <X />,
                  run: () => hide(free.slice(Math.max(0, offset + 1)), tab),
                  disabled: free.length === 0 || index === tabs.length - 1
                },
                {
                  label: '恢复上次关闭的页签',
                  icon: <History />,
                  run: () => {
                    const last = closed.at(-1)
                    if (last) {
                      choose(last)
                    }
                  },
                  disabled: !closed.length
                },
                { label: '关闭页签', icon: <X />, run: () => close(tab) }
              ]}
            >
              <div
                draggable
                ref={active ? selected : null}
                data-current={active}
                className="group flex h-8 shrink-0 items-center rounded-lg pr-0.5 text-muted-foreground data-[current=true]:bg-muted data-[current=true]:text-foreground hover:bg-muted/60"
                onDragStart={(e) => e.dataTransfer.setData('application/nexus-session', tab.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  reorder(e.dataTransfer.getData('application/nexus-session'), tab.id)
                }}
              >
                <Button
                  variant="ghost"
                  className="h-8 gap-1.5 px-2 text-settings-detail font-normal hover:bg-transparent"
                  title={tab.title}
                  aria-pressed={active}
                  onClick={() => choose(tab.id)}
                >
                  {pinned && <Pin className="size-3" />}
                  <Activity items={[tab]} />
                  {tab.sources.length > 0 && <Combine className="size-3.5 text-muted-foreground" />}
                  <span className="max-w-40 truncate">{tab.title}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`关闭页签 ${tab.title}`}
                  title="关闭页签，保留历史和任务"
                  className="size-6 opacity-0 hover:bg-foreground/10 group-hover:opacity-100 group-data-[current=true]:opacity-100 focus:opacity-100"
                  onClick={() => close(tab)}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            </Actions>
          )
        })}
      </div>
      {online && (
        <IconButton label="新建会话" onClick={add}>
          <Plus />
        </IconButton>
      )}
      <More
        label="会话历史"
        icon={<ChevronDown />}
        actions={sessions.map((s) => ({
          id: s.id,
          label: s.title,
          icon: closed.includes(s.id) ? (
            <History />
          ) : s.id === current.id ? (
            <Check />
          ) : (
            <Activity items={[s]} />
          ),
          run: () => choose(s.id)
        }))}
      />
      {canMerge && !empty && (
        <IconButton label="合并会话" onClick={() => merge(current)}>
          <Combine />
        </IconButton>
      )}
    </>
  )
}

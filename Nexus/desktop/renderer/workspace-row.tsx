import { useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Combine,
  Copy,
  GitBranch,
  MessageSquare,
  Plus
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Session, Snapshot } from '../../protocol'
import { Actions, renameAction, type Action, type Rename } from './workbench-controls'
import { Activity } from './session-activity'
export function WorkspaceRow({
  hostId,
  workspace: w,
  name,
  items,
  session,
  row,
  online,
  addSession,
  openWorkspace,
  choose,
  rename,
  sessionActions,
  archive,
  merge
}: {
  hostId: string
  workspace: Snapshot['workspaces'][number]
  name: string
  items: Session[]
  session?: Session
  row: string
  online: boolean
  addSession: (id: string) => void
  openWorkspace: (id: string) => void
  choose: (id: string) => void
  rename: Rename
  sessionActions: (id: string, session: Session) => Action[]
  archive: Action[]
  merge: (s: Session) => void
}) {
  const key = `workspace.expanded.${hostId}.${w.id}`
  const [expanded, setExpanded] = useState(() => localStorage.getItem(key) === '1')
  function toggle(value: boolean) {
    setExpanded(value)
    localStorage.setItem(key, value ? '1' : '0')
  }
  const pinKey = `${key}.pin`
  const [pin, selectPin] = useState(() => localStorage.getItem(pinKey))
  const [copyError, failed] = useState(false)
  const nestedRow = `${row} pl-[17px] has-[>svg]:pl-[17px]`
  const hasSessions = items.length > 0
  const preferred = items.find((s) => s.id === pin)
  const Chevron = expanded ? ChevronDown : ChevronRight
  const add = { label: '新建会话', icon: <Plus />, run: () => addSession(w.id), disabled: !online }
  const combine = (s: Session) => ({
    label: '合并会话',
    icon: <Combine />,
    run: () => merge(s),
    disabled: !online || items.length < 2
  })
  return (
    <>
      <Actions
        actions={[
          add,
          ...(hasSessions
            ? [
                {
                  label: expanded ? '收起会话' : '展开会话',
                  icon: <Chevron />,
                  run: () => toggle(!expanded)
                },
                {
                  label: preferred ? '打开首选会话' : '打开工作区',
                  icon: <GitBranch />,
                  run: () => (preferred ? choose(preferred.id) : openWorkspace(w.id))
                }
              ]
            : []),
          ...(items.length > 1
            ? [combine(items.find((s) => s.id === session?.id) ?? items[0])]
            : []),
          {
            label: '复制路径',
            icon: <Copy />,
            run: () =>
              void navigator.clipboard.writeText(w.path).then(
                () => failed(false),
                () => failed(true)
              )
          },
          renameAction(rename, 'workspace', w.id, w.name),
          ...archive
        ]}
      >
        <Button
          variant="ghost"
          title={w.path}
          className={`${nestedRow} w-full text-[13px] font-[535] text-foreground/85 has-[>svg]:pr-2`}
          aria-label={
            hasSessions ? `${expanded ? '收起' : '展开'}会话 · ${name}` : `新建会话 · ${name}`
          }
          aria-expanded={hasSessions ? expanded : undefined}
          data-current={session?.workspaceId === w.id && !expanded}
          onClick={() => (hasSessions ? toggle(!expanded) : online && addSession(w.id))}
        >
          <GitBranch className="size-4" />
          <span className="truncate">{name}</span>
          {hasSessions && (
            <span className="ml-auto flex shrink-0 items-center gap-3 text-2xs text-muted-foreground">
              <Activity items={items} />
              {items.length}
              <Chevron className="size-3.5" />
            </span>
          )}
        </Button>
      </Actions>
      {copyError && (
        <p role="alert" className="text-xs text-destructive">
          复制路径失败
        </p>
      )}
      {expanded &&
        items
          .slice()
          .sort((a, b) => Number(b.id === pin) - Number(a.id === pin))
          .map((s) => (
            <Actions
              key={s.id}
              actions={[
                { label: '打开会话', icon: <MessageSquare />, run: () => choose(s.id) },
                add,
                {
                  label: pin === s.id ? '取消首选' : '设为首选会话',
                  icon: <MessageSquare />,
                  run: () => {
                    const value = pin === s.id ? '' : s.id
                    localStorage.setItem(pinKey, value)
                    selectPin(value)
                  }
                },
                renameAction(rename, 'session', s.id, s.title),
                combine(s),
                ...sessionActions(w.projectId ?? w.id, s)
              ]}
            >
              <div className="flex">
                <Button
                  variant="ghost"
                  className={`${nestedRow} h-7 text-xs text-muted-foreground hover:text-foreground data-[current=true]:text-foreground`}
                  data-current={s.id === session?.id}
                  onClick={() => choose(s.id)}
                  title={s.title}
                >
                  <span className="grid size-4 shrink-0 place-items-center">
                    <MessageSquare className="size-[13px]" />
                  </span>
                  <span className="truncate">
                    {pin === s.id ? '★ ' : ''}
                    {s.title}
                  </span>
                  <Activity items={[s]} />
                </Button>
              </div>
            </Actions>
          ))}
    </>
  )
}

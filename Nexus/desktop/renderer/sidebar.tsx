import type { PeerEntry } from '../../protocol/peers'
import { ProjectIcon, useLibrary } from './project-library'
import { WorkspaceRow } from './workspace-row'
import { useRailWidth } from './rail-width'
import { useChatRemoval } from './chat-removal'
import { codexBotId } from '../../protocol/bots'
import { BotList } from './codex-bot'

import { AccountFooter } from './account-footer'
import { useState, useRef, lazy, Suspense } from 'react'
import {
  Pin,
  PinOff,
  PanelLeft,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  MessageSquare,
  Plus,
  Search
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Session, Snapshot } from '../../protocol'
import { Activity } from './session-activity'
import { useWorkspaceArchive } from './workspace-archive'
import { HostPicker, type SwitchHost } from './host-picker'
import { Actions, IconButton, renameAction, type Rename } from './workbench-controls'
const WorktreeDialog = lazy(async () => ({
  default: (await import('./worktree-dialog')).WorktreeDialog
}))

type Props = {
  toggle: () => void
  snapshot?: Snapshot
  session?: Session
  alias: string
  hosts: PeerEntry[]
  reloadHosts: () => void
  refresh: () => void
  switchTo: SwitchHost
  failure: string
  choose: (id: string) => void
  openWorkspace: (id: string) => void
  addProject: (id?: string) => void
  addChat: (bot?: 'codex') => void
  merge: (s: Session) => void
  addSession: (workspaceId: string) => void
  onSearch: () => void
  rename: Rename
  created: (id: string) => void
  account: { show: () => void }
}

const row =
  'h-8 min-w-0 flex-1 justify-start gap-2 rounded-lg px-2 text-settings-detail font-normal data-[current=true]:bg-foreground/7'
const heading =
  'mt-4 mb-0.5 flex items-center justify-between pl-2 text-xs font-medium text-muted-foreground'
export function Sidebar({
  toggle,
  snapshot,
  session,
  alias,
  hosts,
  reloadHosts,
  refresh,
  switchTo,
  failure,
  choose,
  openWorkspace,
  addProject,
  addChat,
  merge,
  addSession,
  onSearch,
  account,
  created,
  rename
}: Props) {
  const access = useRef<() => void>(null)
  const pinKey = `pins.${snapshot?.hostId}`
  const [pinned, pin] = useState<string[]>(() => localStorage.getItem(pinKey)?.split(',') ?? [])
  function pinAction(id: string) {
    const active = pinned.includes(id)
    return {
      label: active ? '取消置顶' : '置顶',
      icon: active ? <PinOff /> : <Pin />,
      run: () => {
        const list = active ? pinned.filter((x) => x !== id) : [id, ...pinned]
        localStorage.setItem(pinKey, list.join(','))
        pin(list)
      }
    }
  }
  const rank = (id: string) => (pinned.includes(id) ? pinned.indexOf(id) : Infinity)
  const sort = (a: { id: string }, b: { id: string }) => rank(a.id) - rank(b.id)
  const rail = useRailWidth()
  const removal = useChatRemoval(snapshot?.hostId, refresh)
  const [creating, setCreating] = useState<Snapshot['projects'][number]>()
  const foldKey = `folded.${snapshot?.hostId}`
  const [folded, fold] = useState<string[]>(() => localStorage.getItem(foldKey)?.split(',') ?? [])
  function setFolded(ids: string[]) {
    fold(ids)
    localStorage.setItem(foldKey, ids.join(','))
  }
  const online = !!snapshot && !failure
  const local = online && !alias
  const expand = (id: string) => setFolded(folded.filter((item) => item !== id))
  const library = useLibrary(local ? snapshot : undefined, refresh)
  const archive = useWorkspaceArchive(local ? snapshot : undefined, refresh, created, expand)
  const workspaces = Map.groupBy(snapshot?.workspaces ?? [], (w) => w.projectId)
  const sessions = Map.groupBy(snapshot?.sessions ?? [], (s) => s.workspaceId)
  const chatIds = new Set(snapshot?.workspaces.filter((w) => w.kind === 'chat').map((w) => w.id))
  const chats =
    snapshot?.sessions
      .filter((s) => s.botAvatar === undefined && s.id !== codexBotId && chatIds.has(s.workspaceId))
      .toReversed()
      .sort(sort) ?? []
  return (
    <aside
      style={{ width: rail.width }}
      className="nexus-rail relative flex shrink-0 flex-col border-r border-border bg-sidebar px-3 pb-3 text-sidebar-foreground"
    >
      {rail.handle}
      {removal.dialog}
      <header className="window-bar mb-2 flex h-12 shrink-0 items-center justify-between">
        <IconButton label="收起侧栏" onClick={toggle}>
          <PanelLeft />
        </IconButton>
      </header>
      <HostPicker
        access={access}
        {...{ alias, hosts, snapshot, failure, reloadHosts }}
        switchTo={(name, target) => {
          if (name !== alias) {
            switchTo(name, target)
          } else if (target && target.hostId === snapshot?.hostId) {
            choose(target.sessionId)
          } else {
            refresh()
          }
        }}
      />
      <nav className="min-h-0 flex-1 overflow-auto">
        <BotList
          {...{ snapshot, online, local, session, rename, choose, row, heading, created, addChat }}
          pinAction={pinAction}
          pinned={pinned}
          action={removal.action}
        />
        <div className={heading}>
          Chats
          <div className="flex items-center">
            {snapshot && (
              <IconButton label="快捷搜索" onClick={onSearch}>
                <Search />
              </IconButton>
            )}
            {online && (
              <IconButton label="新建独立聊天" onClick={() => addChat()}>
                <Plus />
              </IconButton>
            )}
          </div>
        </div>
        {chats.map((s) => (
          <Actions
            key={s.id}
            actions={[
              pinAction(s.id),
              renameAction(rename, 'session', s.id, s.title),
              removal.action(s)
            ]}
          >
            <Button
              variant="ghost"
              title={s.title}
              className={`${row} w-full`}
              data-current={s.id === session?.id}
              onClick={() => choose(s.id)}
            >
              <MessageSquare className="text-muted-foreground" />
              <span className="truncate">{s.title}</span>
              {pinned.includes(s.id) && <Pin className="ml-auto size-3" />}
              <Activity items={[s]} />
            </Button>
          </Actions>
        ))}
        {online && !chats.length && (
          <Button
            variant="ghost"
            className={`${row} w-full text-muted-foreground`}
            onClick={() => addChat()}
          >
            <MessageSquare />
            开始聊天
          </Button>
        )}
        <div className={heading}>
          项目{' '}
          {local && (
            <div className="flex">
              {library.restore}
              {archive.button}
              <IconButton label="打开目录" onClick={() => addProject()}>
                <FolderPlus />
              </IconButton>
            </div>
          )}
        </div>
        {snapshot?.projects.toSorted(sort).map((project) => {
          const closed = folded.includes(project.id)
          const dirs = workspaces.get(project.id) ?? []
          const add = () => {
            expand(project.id)
            setCreating(project)
          }
          const FolderIcon = closed ? Folder : FolderOpen
          return (
            <div key={project.id} className="mb-1">
              <div className="group relative flex items-center">
                <Actions
                  actions={[
                    pinAction(project.id),
                    {
                      label: '收起其他项目',
                      icon: <ChevronRight />,
                      disabled: snapshot.projects.length < 2,
                      run: () =>
                        setFolded(
                          snapshot.projects.filter((x) => x.id !== project.id).map((x) => x.id)
                        )
                    },
                    ...(dirs.length
                      ? [
                          {
                            label: dirs.some((w) => w.id === project.id)
                              ? '新建主工作区会话'
                              : '新建会话',
                            icon: <Plus />,
                            run: () => {
                              expand(project.id)
                              addSession((dirs.find((w) => w.id === project.id) ?? dirs[0]).id)
                            },
                            disabled: !online
                          }
                        ]
                      : []),
                    ...(local
                      ? [
                          { label: '新建工作树', icon: <GitBranch />, run: add },
                          {
                            label: '关联已有目录',
                            icon: <FolderPlus />,
                            run: () => addProject(project.id)
                          }
                        ]
                      : []),
                    renameAction(rename, 'project', project.id, project.name),
                    ...archive.projectActions(project.id),
                    ...library.actions(project.id)
                  ]}
                >
                  <Button
                    variant="ghost"
                    className={`${row} h-[34px] text-sm has-[>svg]:px-2`}
                    aria-expanded={!closed}
                    title={project.name}
                    onClick={() =>
                      setFolded(
                        closed ? folded.filter((id) => id !== project.id) : [...folded, project.id]
                      )
                    }
                  >
                    {project.style ? (
                      <ProjectIcon style={project.style} />
                    ) : (
                      <FolderIcon className="text-muted-foreground" />
                    )}
                    <span className="truncate font-[570]">{project.name}</span>
                    {pinned.includes(project.id) && <Pin className="size-3" />}
                    <span
                      className={`ml-auto shrink-0 text-muted-foreground ${local ? 'group-hover:pl-7 group-focus-within:pl-7' : ''}`}
                    >
                      {closed ? (
                        <ChevronRight className="size-3.5" />
                      ) : (
                        <ChevronDown className="size-3.5" />
                      )}
                    </span>
                  </Button>
                </Actions>
                {local && (
                  <div className="absolute right-7 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                    <IconButton label={`新建工作树 · ${project.name}`} onClick={add}>
                      <GitBranch />
                    </IconButton>
                  </div>
                )}
              </div>
              {!closed &&
                dirs.toSorted(sort).map((w) => {
                  const items = sessions.get(w.id) ?? []
                  return (
                    <WorkspaceRow
                      hostId={snapshot.hostId}
                      key={w.id}
                      sessionActions={(id, s) =>
                        local ? [...library.session(id, s.id), removal.action(s, false, id)] : []
                      }
                      workspace={w}
                      name={w.id === project.id && w.name === project.name ? '主工作区' : w.name}
                      {...{ items, session, row, addSession, openWorkspace, choose, rename, merge }}
                      online={online && !snapshot.hasMore}
                      archive={[
                        ...(w.id === project.id ? [] : [pinAction(w.id)]),
                        ...archive.workspaceActions(w.id)
                      ]}
                    />
                  )
                })}
            </div>
          )
        })}
      </nav>
      <AccountFooter access={() => access.current?.()} {...{ alias, online, account }} />
      {library.dialog}
      {archive.dialog}
      {creating && (
        <Suspense fallback={null}>
          <WorktreeDialog
            project={creating}
            onCreated={(id) => {
              setCreating(undefined)
              created(id)
            }}
            onClose={() => setCreating(undefined)}
          />
        </Suspense>
      )}
    </aside>
  )
}

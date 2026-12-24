import { useState, lazy, Suspense } from 'react'
import {
  ChevronDown,
  ChevronRight,
  UserRound,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  LoaderCircle,
  MessageSquare,
  Monitor,
  Plus,
  Search,
  ShieldCheck
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Session, Snapshot } from '../../protocol'
import { busy } from './session-state'
import { Actions, IconButton, renameAction, type Rename } from './workbench-controls'
const WorktreeDialog = lazy(async () => ({
  default: (await import('./worktree-dialog')).WorktreeDialog
}))

type Props = {
  snapshot?: Snapshot
  session?: Session
  alias: string
  hosts: string[]
  reloadHosts: () => void
  switchTo: (alias: string) => void
  failure: string
  choose: (id: string) => void
  openWorkspace: (id: string) => void
  addProject: (id?: string) => void
  addChat: () => void
  addSession: (workspaceId: string) => void
  onSearch: () => void
  rename: Rename
  created: (id: string) => void
  account: { label: string; show: () => void }
}

export function Activity({ items }: { items: Session[] }) {
  if (items.some((s) => s.status === 'approval')) {
    return <ShieldCheck aria-label="等待审批" className="size-3.5 text-status-warning-foreground" />
  }
  if (items.some(busy)) {
    return <LoaderCircle aria-label="执行中" className="size-3 animate-spin" />
  }
  return null
}

const row =
  'h-8 min-w-0 flex-1 justify-start gap-2 rounded-lg px-2 text-settings-detail font-normal data-[current=true]:bg-foreground/7'
const heading =
  'mt-4 mb-0.5 flex items-center justify-between pl-2 text-xs font-medium text-muted-foreground'
export function Sidebar({
  snapshot,
  session,
  alias,
  hosts,
  reloadHosts,
  switchTo,
  failure,
  choose,
  openWorkspace,
  addProject,
  addChat,
  addSession,
  onSearch,
  account,
  created,
  rename
}: Props) {
  const [creating, setCreating] = useState<Snapshot['projects'][number]>()
  const [folded, setFolded] = useState<string[]>([])
  const online = !!snapshot && !failure
  const local = online && !alias
  const hostName = alias || snapshot?.hostName || '本机'
  const workspaces = Map.groupBy(snapshot?.workspaces ?? [], (w) => w.projectId)
  const sessions = Map.groupBy(snapshot?.sessions ?? [], (s) => s.workspaceId)
  const chatIds = new Set(snapshot?.workspaces.filter((w) => w.kind === 'chat').map((w) => w.id))
  const chats = snapshot?.sessions.filter((s) => chatIds.has(s.workspaceId)).toReversed() ?? []
  return (
    <aside className="flex w-56 shrink-0 flex-col bg-sidebar px-3 py-3 text-sidebar-foreground xl:w-60">
      <label className="relative flex h-9 items-center gap-2 rounded-lg px-2 font-medium hover:bg-accent focus-within:ring-2 focus-within:ring-ring">
        <Monitor className="size-4 shrink-0" />
        <span className="truncate" title={hostName}>
          {hostName}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-2xs font-normal text-muted-foreground">
          <span
            className={`size-1.5 rounded-full ${online ? 'bg-status-success' : 'bg-muted-foreground'}`}
          />
          {online ? (alias ? '远程' : '本机') : failure ? '离线' : '连接中'}
        </span>
        <ChevronDown className="size-3.5 text-muted-foreground" />
        <select
          className="absolute inset-0 w-full opacity-0"
          value={alias}
          onFocus={reloadHosts}
          onChange={(e) => switchTo(e.target.value)}
          aria-label="切换主机"
        >
          <option value="">本机</option>
          {[...new Set([...hosts, ...(alias ? [alias] : [])])].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <nav className="min-h-0 flex-1 overflow-auto">
        <div className={heading}>
          Chats{' '}
          {online && (
            <IconButton label="新建独立聊天" onClick={addChat}>
              <Plus />
            </IconButton>
          )}
        </div>
        {chats.map((s) => (
          <Actions key={s.id} actions={[renameAction(rename, 'session', s.id, s.title)]}>
            <Button
              variant="ghost"
              title={s.title}
              className={`${row} w-full`}
              data-current={s.id === session?.id}
              onClick={() => choose(s.id)}
            >
              <MessageSquare className="text-muted-foreground" />
              <span className="truncate">{s.title}</span>
              <Activity items={[s]} />
            </Button>
          </Actions>
        ))}
        {online && !chats.length && (
          <Button
            variant="ghost"
            className={`${row} w-full text-muted-foreground`}
            onClick={addChat}
          >
            <MessageSquare />
            开始聊天
          </Button>
        )}
        <div className={heading}>
          项目{' '}
          {local && (
            <IconButton label="打开目录" onClick={() => addProject()}>
              <FolderPlus />
            </IconButton>
          )}
        </div>
        {snapshot?.projects.map((project) => {
          const closed = folded.includes(project.id)
          const dirs = workspaces.get(project.id) ?? []
          const add = () => {
            setFolded((v) => v.filter((id) => id !== project.id))
            setCreating(project)
          }
          const FolderIcon = closed ? Folder : FolderOpen
          return (
            <div key={project.id} className="mb-1">
              <div className="group flex items-center">
                <Actions
                  actions={[
                    ...(local
                      ? [
                          { label: '新建工作树', icon: <Layers />, run: add },
                          {
                            label: '关联已有目录',
                            icon: <FolderPlus />,
                            run: () => addProject(project.id)
                          }
                        ]
                      : []),
                    renameAction(rename, 'project', project.id, project.name)
                  ]}
                >
                  <Button
                    variant="ghost"
                    className={row}
                    aria-expanded={!closed}
                    title={project.name}
                    onClick={() =>
                      setFolded(
                        closed ? folded.filter((id) => id !== project.id) : [...folded, project.id]
                      )
                    }
                  >
                    <FolderIcon className="text-muted-foreground" />
                    <span className="truncate font-medium">{project.name}</span>
                    {closed ? (
                      <ChevronRight className="size-3 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="size-3 text-muted-foreground" />
                    )}
                  </Button>
                </Actions>
                {local && (
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                    <IconButton label={`新建工作树 · ${project.name}`} onClick={add}>
                      <Plus />
                    </IconButton>
                  </div>
                )}
              </div>
              {!closed &&
                dirs.map((w) => {
                  const items = sessions.get(w.id) ?? []
                  return (
                    <Actions
                      key={w.id}
                      actions={[
                        {
                          label: '新建会话',
                          icon: <Plus />,
                          run: () => addSession(w.id),
                          disabled: !online
                        },
                        renameAction(rename, 'workspace', w.id, w.name)
                      ]}
                    >
                      <Button
                        variant="ghost"
                        title={w.path}
                        className={`${row} w-full pl-6`}
                        data-current={session?.workspaceId === w.id}
                        onClick={() => openWorkspace(w.id)}
                      >
                        <Layers className="size-3.5 text-muted-foreground" />
                        <span className="truncate">
                          {w.id === project.id && w.name === project.name ? '主工作区' : w.name}
                        </span>
                        <span className="ml-auto flex items-center gap-1.5 text-2xs text-muted-foreground">
                          <Activity items={items} />
                          {items.length}
                        </span>
                      </Button>
                    </Actions>
                  )
                })}
            </div>
          )
        })}
      </nav>
      <div className="flex items-center gap-2 px-2 pt-2 text-xs font-semibold">
        {alias ? (
          <span className="truncate text-muted-foreground">Nexus · 远程</span>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            disabled={!online}
            aria-label="账户管理"
            title={account.label}
            className="min-w-0 gap-2 px-0.5 text-xs"
            onClick={account.show}
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-foreground text-background">
              <UserRound className="size-3.5" />
            </span>
            <span className="truncate">{account.label}</span>
          </Button>
        )}
        <div className="ml-auto">
          {snapshot && (
            <IconButton label="快捷搜索" onClick={onSearch}>
              <Search />
            </IconButton>
          )}
        </div>
      </div>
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

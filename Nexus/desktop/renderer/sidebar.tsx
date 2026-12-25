import type { PeerEntry } from '../../protocol/peers'
import { useRailWidth } from './rail-width'
import { useChatRemoval } from './chat-removal'
import { codexBotId } from '../../protocol/bots'
import { CodexBot } from './codex-bot'

import { AccountFooter } from './account-footer'
import { useState, lazy, Suspense } from 'react'
import {
  PanelLeft,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  LoaderCircle,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Session, Snapshot } from '../../protocol'
import { busy } from './session-state'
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
  addSession,
  onSearch,
  account,
  created,
  rename
}: Props) {
  const rail = useRailWidth()
  const removal = useChatRemoval(snapshot?.hostId, refresh)
  const [creating, setCreating] = useState<Snapshot['projects'][number]>()
  const [folded, setFolded] = useState<string[]>([])
  const online = !!snapshot && !failure
  const local = online && !alias
  const expand = (id: string) => setFolded((v) => v.filter((item) => item !== id))
  const archive = useWorkspaceArchive(local ? snapshot : undefined, refresh, created, expand)
  const workspaces = Map.groupBy(snapshot?.workspaces ?? [], (w) => w.projectId)
  const sessions = Map.groupBy(snapshot?.sessions ?? [], (s) => s.workspaceId)
  const chatIds = new Set(snapshot?.workspaces.filter((w) => w.kind === 'chat').map((w) => w.id))
  const bot = snapshot?.sessions.find((s) => s.id === codexBotId)
  const chats =
    snapshot?.sessions
      .filter((s) => s.id !== codexBotId && chatIds.has(s.workspaceId))
      .toReversed() ?? []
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
        <div className={heading}>Bots</div>
        <CodexBot
          online={online}
          current={session?.id === codexBotId}
          session={bot}
          rename={rename}
          clear={bot ? removal.action(bot) : undefined}
          row={row}
          open={() => (bot ? choose(bot.id) : addChat('codex'))}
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
            actions={[renameAction(rename, 'session', s.id, s.title), removal.action(s)]}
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
              {archive.button}
              <IconButton label="打开目录" onClick={() => addProject()}>
                <FolderPlus />
              </IconButton>
            </div>
          )}
        </div>
        {snapshot?.projects.map((project) => {
          const closed = folded.includes(project.id)
          const dirs = workspaces.get(project.id) ?? []
          const add = () => {
            expand(project.id)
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
                    renameAction(rename, 'project', project.id, project.name),
                    ...archive.projectActions(project.id)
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
                        renameAction(rename, 'workspace', w.id, w.name),
                        ...archive.workspaceActions(w.id)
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
      <AccountFooter {...{ alias, online, account }} />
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

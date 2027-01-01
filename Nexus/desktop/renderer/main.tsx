import { codexBotId } from '../../protocol/bots'
import { IdentityProvider } from './identity-provider'
import { AccountData } from './account-data'
import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CircleAlert,
  FolderOpen,
  FolderPlus,
  MessageSquare,
  PanelLeft,
  PanelRight
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Conversation } from './conversation'
import { CitationProvider } from './citations'
import { explain } from './session-state'
import { Sidebar } from './sidebar'
import type { Destination, SwitchHost } from './host-picker'
import { Inspector, useInspector } from './inspector'
import { SessionTabs } from './session-tabs'
import { useHost, useSessions } from './host-state'
import { useLocalAccount } from './local-account'
import { IconButton, RenameDialog, type RenameTarget } from './workbench-controls'
import { useHostNavigation } from './host-navigation'
import type { Snapshot, Session } from '../../protocol'
import { useWorkbenchLayout } from './workbench-layout'
import './workbench.css'

const api = window.nexus
const MergeDialog = lazy(async () => ({ default: (await import('./merge-dialog')).MergeDialog }))
const QuickSearch = lazy(async () => ({ default: (await import('./quick-search')).QuickSearch }))
document.documentElement.classList.add('dark')

type Route = { seed?: Snapshot; alias: string; target?: Destination }
function Workbench({ seed, alias, target, switchTo }: Route & { switchTo: SwitchHost }) {
  const { snapshot, hosts, failure, refresh, reloadHosts } = useHost(alias, seed)
  const { choose, session, jump, openWorkspace, empty, closeLast, opening, setOpening } =
    useSessions(snapshot, target)
  const [error, setError] = useState('')
  const { show, setShow, small, search, setSearch } = useWorkbenchLayout()
  const [merge, setMerge] = useState<Session>()
  const [edit, rename] = useState<RenameTarget>()
  const workspace = snapshot?.workspaces.find((w) => w.id === session?.workspaceId)
  const folder = workspace?.kind === 'folder'
  const online = !!snapshot && !failure
  const account = useLocalAccount(alias ? undefined : snapshot?.hostId)
  const inspector = useInspector(
    snapshot?.hostId,
    workspace?.id,
    !alias && online ? session : undefined
  )
  const right = !!workspace && inspector.panel.open
  const compact = right && !inspector.panel.full

  useEffect(() => {
    if (opening && (session?.id === opening || failure)) {
      setOpening(undefined)
    }
  }, [opening, session?.id, failure, setOpening])
  function created(id: string) {
    choose(id)
    setOpening(id)
    setError('')
    refresh()
  }
  async function add(request: Promise<string | null>) {
    try {
      const id = await request
      if (id) {
        created(id)
      }
    } catch (reason) {
      setOpening(undefined)
      setError(explain(reason))
    }
  }
  function create(request: () => Promise<string>) {
    if (!opening && online) {
      setOpening('creating')
      void add(request())
    }
  }
  const addChat = (bot?: 'codex') => create(() => api.newChat(bot))
  const addProject = (projectId?: string) => void add(api.chooseFolder(projectId))
  const addSession = (id: string) => create(() => api.newSession(id))
  const full = right && inspector.panel.full
  const sidebar = show && !full && !(compact && small)

  return (
    <AccountData.Provider value={account.data}>
      <CitationProvider
        hostId={snapshot?.hostId}
        workspaceId={folder && !alias ? workspace.id : undefined}
        sessionId={folder && !alias && !empty ? session?.id : undefined}
      >
        <main className="relative flex h-dvh select-none text-sm">
          {sidebar && (
            <Sidebar
              key={snapshot?.hostId}
              merge={setMerge}
              {...{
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
                rename
              }}
              toggle={() => setShow(false)}
              onSearch={() => setSearch(true)}
              account={account}
              created={created}
            />
          )}
          <section inert={full} className="flex min-w-0 flex-1 flex-col">
            <header className="window-bar flex h-12 shrink-0 items-center gap-1 px-3">
              {!sidebar && (
                <IconButton
                  label="展开侧栏"
                  onClick={() => {
                    if (compact && small) {
                      inspector.update({ open: false })
                    }
                    setShow(true)
                  }}
                >
                  <PanelLeft />
                </IconButton>
              )}
              {session &&
                snapshot &&
                (folder ? (
                  <SessionTabs
                    refresh={refresh}
                    invite={alias ? undefined : () => inspector.open('project')}
                    beside={inspector.beside}
                    key={session.workspaceId}
                    {...{ snapshot, online, choose, merge: setMerge, rename, empty, closeLast }}
                    current={session}
                    add={() => addSession(session.workspaceId)}
                  />
                ) : (
                  <h1 className="flex-1 truncate text-center text-settings-detail font-medium">
                    {session.title}
                  </h1>
                ))}
              {workspace && !right && (
                <div className="ml-auto">
                  <IconButton label="展开右栏" onClick={() => inspector.update({ open: true })}>
                    <PanelRight />
                  </IconButton>
                </div>
              )}
            </header>
            {(failure || error) && (
              <div
                role="alert"
                className="mx-5 flex items-center gap-3 rounded-lg bg-muted px-3 py-2 text-xs"
              >
                <CircleAlert className="size-4" />
                {failure || error}
                <Button
                  className="ml-auto"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setError('')
                    refresh()
                  }}
                >
                  {failure ? '重试' : '关闭'}
                </Button>
              </div>
            )}
            {opening && opening !== session?.id ? (
              <div role="status" className="m-auto text-xs text-muted-foreground">
                正在打开会话…
              </div>
            ) : session && folder && empty ? (
              <div className="m-auto flex flex-col items-center gap-2 pb-12">
                <h2 className="text-sm font-medium">{workspace.name}</h2>
                <Button
                  size="sm"
                  variant="secondary"
                  className="max-w-60"
                  onClick={() => choose(session.id)}
                >
                  <span className="truncate">重新打开 · {session.title}</span>
                </Button>
              </div>
            ) : session && snapshot ? (
              <Conversation
                primary
                local={!alias}
                ready={account.ready}
                key={
                  session.id === codexBotId || session.botAvatar !== undefined
                    ? session.id + snapshot.revision.split('.')[0]
                    : session.id
                }
                {...{ snapshot, session, online, refresh, jump, choose }}
              />
            ) : (
              <div className="m-auto flex flex-col items-center gap-3 pb-16 text-center">
                <div className="mb-1 grid size-12 place-items-center rounded-2xl bg-muted">
                  <FolderOpen className="size-6" />
                </div>
                <h1 className="text-lg font-semibold tracking-tight">
                  {online
                    ? target
                      ? '此任务的会话已不可用'
                      : '开始新的工作'
                    : failure
                      ? '主机不可用'
                      : '正在连接主机'}
                </h1>
                {online && (
                  <div className="mt-2 flex items-center gap-2">
                    {!alias && (
                      <Button size="sm" onClick={() => addProject()}>
                        <FolderPlus />
                        选择工作目录
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => addChat()}>
                      <MessageSquare />
                      新建聊天
                    </Button>
                  </div>
                )}
              </div>
            )}
          </section>
          {account.dialog}
          {workspace && inspector.mounted && snapshot && (
            <Inspector
              current={session?.id}
              key={workspace.id}
              workspaceId={workspace.id}
              created={created}
              files={folder}
              {...{ inspector, snapshot, online, refresh, choose }}
              ready={account.ready}
              local={!alias}
            />
          )}
          <Suspense fallback={null}>
            {snapshot && search && (
              <QuickSearch
                snapshot={snapshot}
                current={session}
                local={!alias}
                onClose={() => setSearch(false)}
                onSession={(id, sequence) => {
                  if (inspector.panel.full) {
                    inspector.update({ full: false })
                  }
                  choose(id, sequence)
                }}
                onFile={(id, target) => {
                  if (workspace?.id === id) {
                    inspector.open('files', target)
                  }
                }}
              />
            )}
            {snapshot && merge && (
              <MergeDialog
                snapshot={snapshot}
                current={merge}
                onClose={() => setMerge(undefined)}
                onMerged={(id) => {
                  setMerge(undefined)
                  created(id)
                }}
              />
            )}
          </Suspense>
          {snapshot && edit && (
            <RenameDialog target={edit} onClose={() => rename(undefined)} refresh={refresh} />
          )}
        </main>
      </CitationProvider>
    </AccountData.Provider>
  )
}

const initial = localStorage.getItem('activeHost') ?? ''
api.selectHost(initial)
function App() {
  const { route, switchTo, notice } = useHostNavigation(initial)
  return (
    <>
      <Workbench key={route.alias} {...route} switchTo={switchTo} />
      {notice}
    </>
  )
}
const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <IdentityProvider>
      <App />
    </IdentityProvider>
  )
}

import { useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown,
  CircleAlert,
  Command,
  FolderOpen,
  FolderPlus,
  Layers,
  LoaderCircle,
  Monitor,
  PanelLeft,
  Plus,
  ShieldCheck
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Conversation } from './conversation'
import { busy, explain } from './session-state'
import type { Snapshot } from '../../protocol'
import './workbench.css'

const api = window.nexus
const theme = matchMedia('(prefers-color-scheme: dark)')
function appearance() {
  document.documentElement.classList.toggle('dark', theme.matches)
}
appearance()
theme.addEventListener('change', appearance)
function IconButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="shrink-0 text-muted-foreground"
      onClick={onClick}
      title={label}
      aria-label={label}
    >
      {children}
    </Button>
  )
}

function Workbench({ alias, switchTo }: { alias: string; switchTo: (name: string) => void }) {
  const [hosts, setHosts] = useState<string[]>([])
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [chosen, setChosen] = useState('')
  const [failure, setFailure] = useState('')
  const [error, setError] = useState('')
  const [show, setShow] = useState(true)
  const [sync, setSync] = useState(0)
  const refresh = () => setSync((n) => n + 1)
  useEffect(() => {
    let live = true
    let timer: number
    void api
      .hosts()
      .then((names) => {
        if (live) {
          setHosts(names)
        }
      })
      .catch(() => {})
    async function poll() {
      let next = 1200
      try {
        const data = await api.snapshot()
        if (!live) {
          return
        }
        setSnapshot(data)
        setFailure('')
        next = data.sessions.some(busy) ? 300 : 1000
      } catch (reason) {
        if (live) {
          if (alias) {
            setSnapshot(undefined)
          }
          setFailure(explain(reason))
        }
      }
      if (live) {
        timer = window.setTimeout(() => void poll(), next)
      }
    }
    void poll()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [sync, alias])

  const sessions = snapshot?.sessions ?? []
  const selectedKey = `selected.${snapshot?.hostId}`
  const selectedId = chosen || localStorage.getItem(selectedKey)
  const session = sessions.find((s) => s.id === selectedId) ?? sessions[0]
  function choose(id: string) {
    setChosen(id)
    if (snapshot) {
      localStorage.setItem(selectedKey, id)
      const workspace = sessions.find((s) => s.id === id)?.workspaceId
      if (workspace) {
        localStorage.setItem(`${selectedKey}.${workspace}`, id)
      }
    }
    setError('')
  }
  async function add(workspace?: string) {
    try {
      const id = workspace ? await api.newSession(workspace) : await api.chooseFolder()
      if (id) {
        choose(id)
        refresh()
      }
    } catch (reason) {
      setError(explain(reason))
    }
  }
  const tabs = sessions.filter((s) => s.workspaceId === session?.workspaceId)
  const online = !!snapshot && !failure
  const hostName = alias || snapshot?.hostName || '本机'
  const otherHosts = [...new Set([...hosts, ...(alias ? [alias] : [])])]
  return (
    <main className="flex h-dvh select-none text-sm">
      {show && (
        <aside className="flex w-64 shrink-0 flex-col bg-sidebar px-3 py-3 text-sidebar-foreground">
          <label className="relative flex h-10 items-center gap-2 rounded-lg px-2 font-medium hover:bg-accent focus-within:ring-2 focus-within:ring-ring">
            <Monitor className="size-4 shrink-0" />
            <span className="truncate">{hostName}</span>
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
              onFocus={() =>
                void api
                  .hosts()
                  .then(setHosts)
                  .catch((reason) => setError(explain(reason)))
              }
              onChange={(e) => switchTo(e.target.value)}
              aria-label="切换主机"
            >
              <option value="">本机</option>
              {otherHosts.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-5 mb-1 flex items-center justify-between pl-2 text-xs font-medium text-muted-foreground">
            工作树
            {!alias && (
              <IconButton label="打开目录" onClick={() => void add()}>
                <FolderPlus />
              </IconButton>
            )}
          </div>
          <nav className="min-h-0 flex-1 overflow-auto">
            {snapshot?.workspaces.map((w) => {
              const items = sessions.filter((s) => s.workspaceId === w.id)
              const selected = w.id === session?.workspaceId
              return (
                <Button
                  key={w.id}
                  variant="ghost"
                  title={w.path}
                  data-current={selected}
                  className="h-9 w-full justify-start gap-2 rounded-lg px-2 text-settings-detail font-normal data-[current=true]:bg-foreground/7"
                  onClick={() => {
                    const saved = localStorage.getItem(`${selectedKey}.${w.id}`)
                    choose(
                      items.find((s) => s.status === 'approval')?.id ??
                        items.find((s) => s.id === saved)?.id ??
                        items[0].id
                    )
                  }}
                >
                  <Layers className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{w.name}</span>
                  <span className="ml-auto flex items-center gap-1 text-2xs text-muted-foreground">
                    {items.some((s) => s.status === 'approval') ? (
                      <ShieldCheck className="size-3.5" />
                    ) : items.some(busy) ? (
                      <LoaderCircle className="size-3 animate-spin" />
                    ) : null}
                    {items.length}
                  </span>
                </Button>
              )
            })}
          </nav>
          <div className="flex items-center gap-2 px-2 py-1 text-xs font-semibold">
            <span className="grid size-6 place-items-center rounded-lg bg-foreground text-background">
              <Command className="size-3.5" />
            </span>
            Nexus
          </div>
        </aside>
      )}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-1 px-3">
          <IconButton label={show ? '收起侧栏' : '展开侧栏'} onClick={() => setShow((v) => !v)}>
            <PanelLeft />
          </IconButton>
          <div className="flex min-w-0 gap-1 overflow-x-auto">
            {tabs.map((tab) => (
              <Button
                variant="ghost"
                key={tab.id}
                data-current={tab.id === session?.id}
                title={tab.title}
                onClick={() => choose(tab.id)}
                className="h-8 min-w-20 shrink-0 rounded-lg px-3 text-settings-detail font-normal text-muted-foreground data-[current=true]:bg-muted data-[current=true]:font-medium data-[current=true]:text-foreground"
              >
                {tab.status === 'approval' ? (
                  <ShieldCheck />
                ) : busy(tab) ? (
                  <LoaderCircle className="size-3 animate-spin" />
                ) : null}
                <span className="max-w-44 truncate">{tab.title}</span>
              </Button>
            ))}
          </div>
          {session && online && (
            <IconButton label="新建会话" onClick={() => void add(session.workspaceId)}>
              <Plus />
            </IconButton>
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
              重试
            </Button>
          </div>
        )}
        {session && snapshot ? (
          <Conversation
            key={session.id}
            snapshot={snapshot}
            session={session}
            online={online}
            refresh={refresh}
          />
        ) : (
          <div className="m-auto flex flex-col items-center gap-3 pb-16 text-center">
            <div className="mb-1 grid size-12 place-items-center rounded-2xl bg-muted">
              <FolderOpen className="size-6" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight">
              {online ? '从一个目录开始' : failure ? '主机不可用' : '正在连接主机'}
            </h1>
            {online && (
              <p className="text-settings-detail text-muted-foreground">
                {alias
                  ? '请先在执行主机上打开工作目录。'
                  : '已有项目或普通文件夹都可以，无需 Git。'}
              </p>
            )}
            {online && !alias && (
              <Button size="sm" onClick={() => void add()} className="mt-2 rounded-lg px-4">
                <FolderPlus />
                选择工作目录
              </Button>
            )}
          </div>
        )}
      </section>
    </main>
  )
}

function App() {
  const [alias, setAlias] = useState('')
  return (
    <Workbench
      key={alias}
      alias={alias}
      switchTo={(name) => {
        api.selectHost(name)
        setAlias(name)
      }}
    />
  )
}
const root = document.getElementById('root')
if (root) {
  createRoot(root).render(<App />)
}

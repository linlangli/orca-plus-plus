import { useRailWidth } from './rail-width'
import { PagePreview } from './page-preview'
import { lazy, Suspense, useState, useRef, useEffect } from 'react'
import {
  Globe,
  SquareTerminal,
  Columns2,
  MessageSquare,
  FileDiff,
  Files,
  Maximize2,
  Minimize2,
  PanelRight,
  Plus,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FilePanel } from './file-panel'
import { More, IconButton } from './workbench-controls'

import type { Snapshot } from '../../protocol'
import { SideChat } from './side-chat'
const TerminalPanel = lazy(async () => ({
  default: (await import('./terminal-panel')).TerminalPanel
}))
type Mode = 'files' | 'changes' | 'chat' | 'terminal' | 'page' | 'session'
type Target = { path: string; line?: number; column?: number }
type Panel = {
  tabs: Mode[]
  current?: Mode
  open: boolean
  full: boolean
  target?: Target
  revision?: number
}

function restore(key: string): Panel {
  const saved = localStorage.getItem(key)?.split(',') ?? []
  const tabs = saved
    .slice(2)
    .filter(
      (s): s is Mode =>
        s === 'files' ||
        s === 'changes' ||
        s === 'chat' ||
        s === 'terminal' ||
        s === 'page' ||
        s === 'session'
    )
  return {
    open: saved[0] === 'open',
    full: false,
    current: tabs.find((s) => s === saved[1]) ?? tabs[0],
    tabs
  }
}

export function useInspector(hostId?: string, workspaceId?: string) {
  const key = `panel.${hostId}.${workspaceId}`
  const [state, setState] = useState<{ key: string; panel: Panel }>()
  const panel = state?.key === key ? state.panel : restore(key)
  function update(change: Partial<Panel>) {
    const next = { ...panel, ...change }
    setState({ key, panel: next })
    localStorage.setItem(key, [next.open ? 'open' : 'closed', next.current, ...next.tabs].join(','))
  }
  const viewKey = (mode: Mode) => `${key}.${mode}`
  function beside(id: string) {
    localStorage.setItem(viewKey('session'), id)
    open('session')
  }
  function open(mode: Mode, target?: Target) {
    if (target) {
      localStorage.setItem(viewKey(mode), `read:${target.path}`)
    }
    update({
      open: true,
      current: mode,
      tabs: panel.tabs.includes(mode) ? panel.tabs : [...panel.tabs, mode],
      ...(target && { target, revision: (panel.revision ?? 0) + 1 })
    })
  }
  function close(mode: Mode) {
    localStorage.removeItem(viewKey(mode))
    sessionStorage.removeItem(viewKey(mode))
    if (mode === 'terminal' && workspaceId) {
      void import('./terminal-panel').then((m) => m.closeTerminal(workspaceId))
    }
    const tabs = panel.tabs.filter((m) => m !== mode)
    const current =
      panel.current === mode
        ? tabs[Math.min(panel.tabs.indexOf(mode), tabs.length - 1)]
        : panel.current
    update({ tabs, current, ...(mode === 'files' && { target: undefined }) })
  }
  return { panel, open, close, update, viewKey, beside }
}

const modes = [
  { mode: 'terminal', label: '终端', Icon: SquareTerminal },
  { mode: 'page', label: '页面', Icon: Globe },
  { mode: 'session', label: '并排会话', Icon: Columns2 },
  { mode: 'files', label: '文件', Icon: Files },
  { mode: 'changes', label: '变更', Icon: FileDiff },
  { mode: 'chat', label: '临时聊天', Icon: MessageSquare }
] as const
export function Inspector({
  current,
  workspaceId,
  inspector,
  files,
  snapshot,
  online,
  local,
  ready,
  refresh,
  choose
}: {
  workspaceId: string
  current?: string
  inspector: ReturnType<typeof useInspector>
  files: boolean
  snapshot: Snapshot
  online: boolean
  local: boolean
  ready: () => boolean
  refresh: () => void
  choose: (id: string) => void
}) {
  const { panel, open, close, update } = inspector
  const rail = useRailWidth(true)
  const activeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activeButton.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [panel.current, rail.width, panel.full])
  function reorder(from: string, to: Mode) {
    const tabs = [...panel.tabs]
    const names: readonly string[] = tabs
    const start = names.indexOf(from)
    const end = tabs.indexOf(to)
    if (start === -1 || end === -1 || start === end) {
      return
    }
    tabs.splice(end, 0, ...tabs.splice(start, 1))
    update({ tabs })
  }
  const directory = snapshot.workspaces.find((w) => w.id === workspaceId)
  const actions = modes
    .filter(
      ({ mode }) =>
        (mode === 'session'
          ? directory?.kind === 'folder'
          : files || mode === 'chat' || mode === 'page') && !panel.tabs.includes(mode)
    )
    .map(({ mode, label, Icon }) => ({
      label,
      icon: <Icon />,
      run: () => open(mode)
    }))
  return (
    <aside
      style={panel.full ? undefined : { width: rail.width }}
      aria-label="工作树预览"
      className={`${panel.full ? 'absolute inset-0 z-20' : 'relative min-w-80'} ${panel.open ? 'flex' : 'hidden'} shrink-0 flex-col border-l border-border bg-background`}
    >
      {!panel.full && rail.handle}
      <header
        data-full={panel.full}
        className="window-bar flex h-12 shrink-0 items-center gap-1 border-b border-border px-2"
      >
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {panel.tabs.map((mode) => {
            const active = panel.current === mode
            const entry = modes.find((item) => item.mode === mode)
            const title = entry?.label
            const Icon = entry?.Icon
            return (
              <div
                key={mode}
                data-active={active}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/nexus-tool', mode)}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('application/nexus-tool')) {
                    e.preventDefault()
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  reorder(e.dataTransfer.getData('application/nexus-tool'), mode)
                }}
                className="flex shrink-0 items-center rounded-lg pr-1 data-[active=true]:bg-muted"
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2 text-xs"
                  onClick={() => open(mode)}
                  ref={active ? activeButton : undefined}
                  aria-pressed={active}
                >
                  {Icon && <Icon className="size-3.5" />}
                  {title}
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="size-5 text-muted-foreground"
                  onClick={() => close(mode)}
                  aria-label={`关闭${title}`}
                >
                  <X className="size-3" />
                </Button>
              </div>
            )
          })}
        </div>
        {actions.length > 0 && <More label="添加页面" icon={<Plus />} actions={actions} />}
        <IconButton
          label={panel.full ? '还原右栏' : '全屏右栏'}
          onClick={() => update({ full: !panel.full })}
        >
          {panel.full ? <Minimize2 /> : <Maximize2 />}
        </IconButton>
        <IconButton label="收起右栏" onClick={() => update({ open: false, full: false })}>
          <PanelRight />
        </IconButton>
      </header>
      {!panel.tabs.length && (
        <div className="m-auto flex flex-col items-center gap-2 pb-12">
          <More label="选择页面类型" icon={<Plus />} actions={actions} />
          <h3 className="font-medium">添加页面</h3>
          <div className="flex flex-wrap justify-center gap-1">
            {actions.map((a) => (
              <Button
                variant="ghost"
                key={a.label}
                size="sm"
                className="text-xs text-muted-foreground"
                onClick={a.run}
              >
                {a.icon}
                {a.label}
              </Button>
            ))}
          </div>
        </div>
      )}
      {panel.tabs.includes('page') && (
        <PagePreview
          visible={panel.open && panel.current === 'page'}
          storageKey={inspector.viewKey('page')}
          local={local}
        />
      )}
      {panel.tabs.includes('terminal') && files && directory && (
        <Suspense fallback={null}>
          <TerminalPanel
            visible={panel.open && panel.current === 'terminal'}
            workspace={workspaceId}
            path={directory.path}
          />
        </Suspense>
      )}
      {(panel.current === 'chat' || panel.current === 'session') && (
        <SideChat
          key={panel.current + String(localStorage.getItem(inspector.viewKey(panel.current)))}
          storageKey={inspector.viewKey(panel.current)}
          workspace={panel.current === 'session' ? workspaceId : undefined}
          current={current}
          {...{ snapshot, online, ready, local, refresh }}
          move={(id) => {
            update({ open: false, full: false })
            choose(id)
          }}
        />
      )}
      {panel.tabs.map((mode) =>
        mode !== 'files' && mode !== 'changes' ? null : (
          <div key={mode} className={panel.current === mode ? 'min-h-0 flex-1' : 'hidden'}>
            <FilePanel
              viewKey={inspector.viewKey(mode)}
              key={mode === 'files' ? panel.revision : 0}
              workspaceId={workspaceId}
              mode={mode}
              target={mode === 'files' ? panel.target : undefined}
            />
          </div>
        )
      )}
    </aside>
  )
}

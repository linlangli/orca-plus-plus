import { ProjectPanel } from './project-panel'
import { useRailWidth } from './rail-width'
import { PagePreview } from './page-preview'
import { lazy, Suspense, useRef, useEffect } from 'react'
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
  Users,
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
import { useInspector, type Mode } from './inspector-state'
export { useInspector }
const modes = [
  { mode: 'project', label: '项目协作', Icon: Users },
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
  created,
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
  created: (id: string) => void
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
        (mode === 'project' || mode === 'terminal'
          ? local && files
          : mode === 'session'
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
      {panel.tabs.includes('project') && local && files && (
        <div className={panel.current === 'project' ? 'flex min-h-0 flex-1' : 'hidden'}>
          <ProjectPanel
            key={current}
            snapshot={snapshot}
            workspace={workspaceId}
            current={current}
            created={created}
          />
        </div>
      )}
      {panel.tabs.includes('page') && (
        <PagePreview
          key={panel.agent ?? 'manual'}
          agent={panel.agent}
          job={
            local && current && current === panel.agent
              ? snapshot.sessions.find((s) => s.id === current)?.browserJob
              : undefined
          }
          visible={panel.open && panel.current === 'page'}
          storageKey={inspector.viewKey('page')}
          local={local}
        />
      )}
      {panel.tabs.includes('terminal') && local && files && directory && (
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
            {!local &&
            (!online ||
              !snapshot.projects.some((p) => p.id === directory?.projectId && p.sharedFiles)) ? (
              <p className="p-3 text-xs text-muted-foreground">
                {online ? '请在执行主机的「项目协作」中允许远程读取此项目' : '等待主机恢复连接'}
              </p>
            ) : (
              <FilePanel
                local={local}
                viewKey={inspector.viewKey(mode)}
                key={mode === 'files' ? panel.revision : 0}
                workspaceId={workspaceId}
                mode={mode}
                target={mode === 'files' ? panel.target : undefined}
              />
            )}
          </div>
        )
      )}
    </aside>
  )
}

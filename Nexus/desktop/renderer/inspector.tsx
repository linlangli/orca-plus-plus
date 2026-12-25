import { useState } from 'react'
import {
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
type Mode = 'files' | 'changes' | 'chat'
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
    .filter((s): s is Mode => s === 'files' || s === 'changes' || s === 'chat')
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
    const tabs = panel.tabs.filter((m) => m !== mode)
    const current =
      panel.current === mode
        ? tabs[Math.min(panel.tabs.indexOf(mode), tabs.length - 1)]
        : panel.current
    update({ tabs, current, ...(mode === 'files' && { target: undefined }) })
  }
  return { panel, open, close, update, viewKey }
}

const modes = [
  { mode: 'files', label: '文件', Icon: Files },
  { mode: 'changes', label: '变更', Icon: FileDiff },
  { mode: 'chat', label: '临时聊天', Icon: MessageSquare }
] as const
export function Inspector({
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
  const actions = modes
    .filter(({ mode }) => (files || mode === 'chat') && !panel.tabs.includes(mode))
    .map(({ mode, label, Icon }) => ({
      label,
      icon: <Icon />,
      run: () => open(mode)
    }))
  return (
    <aside
      aria-label="工作树预览"
      className={`${panel.full ? 'absolute inset-0 z-20' : 'w-[35%] min-w-80'} flex shrink-0 flex-col border-l border-border bg-background`}
    >
      <header
        data-full={panel.full}
        className="window-bar flex h-12 shrink-0 items-center gap-1 border-b border-border px-2"
      >
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {panel.tabs.map((mode) => {
            const active = panel.current === mode
            const title = modes.find((item) => item.mode === mode)?.label
            return (
              <div
                key={mode}
                data-active={active}
                className="flex shrink-0 items-center rounded-lg pr-1 data-[active=true]:bg-muted"
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2 text-xs"
                  onClick={() => open(mode)}
                  aria-pressed={active}
                >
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
      {panel.current === 'chat' && (
        <SideChat
          storageKey={inspector.viewKey('chat')}
          {...{ snapshot, online, ready, local, refresh }}
          move={(id) => {
            update({ open: false, full: false })
            choose(id)
          }}
        />
      )}
      {panel.tabs.map((mode) =>
        mode === 'chat' ? null : (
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

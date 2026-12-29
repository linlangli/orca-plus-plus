import { useState, useEffect, useRef } from 'react'
import type { Session } from '../../protocol'
export type Mode = 'project' | 'files' | 'changes' | 'chat' | 'terminal' | 'page' | 'session'
type Target = { path: string; line?: number; column?: number }
type Panel = {
  tabs: Mode[]
  current?: Mode
  open: boolean
  full: boolean
  target?: Target
  revision?: number
  agent?: string
  openedBy?: string
}

function restore(key: string): Panel {
  const saved = localStorage.getItem(key)?.split(',') ?? []
  const tabs = saved
    .slice(2)
    .filter(
      (s): s is Mode =>
        s === 'project' ||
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

export function useInspector(hostId?: string, workspaceId?: string, session?: Session) {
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
    update({
      tabs,
      current,
      ...(mode === 'page' && { agent: undefined }),
      ...(mode === 'files' && { target: undefined })
    })
  }
  const job = session?.browserJob
  if (session && job && !job.external && job.id !== panel.openedBy) {
    setState({
      key,
      panel: {
        ...panel,
        openedBy: job.id,
        open: true,
        full: false,
        current: 'page',
        agent: session.id,
        tabs: panel.tabs.includes('page') ? panel.tabs : [...panel.tabs, 'page']
      }
    })
  }
  const external = job?.external ? job.id : undefined
  const handled = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (external && handled.current !== external) {
      handled.current = external
      void window.nexus.runBrowser(external).catch(() => undefined)
    }
  }, [external])
  const mounted = panel.open || panel.tabs.includes('page') || panel.tabs.includes('project')
  return { panel, open, close, update, viewKey, beside, mounted }
}

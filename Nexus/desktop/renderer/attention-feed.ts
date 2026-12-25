import type { PeerEntry } from '../../protocol/peers'
import { useEffect, useMemo, useState } from 'react'
import type { Snapshot } from '../../protocol'
import type { Attention, Task } from '../../protocol/attention'

const recent = (status: Task['status']) => status === 'idle' || status === 'stopped'

function focusedHost(snapshot: Snapshot, open: boolean): Attention {
  const { hostId, hostName, sessions } = snapshot
  const items: Task[] = []
  const latest = new Set<string>()
  if (open) {
    const completed = new Set(
      sessions.filter((s) => s.runId && recent(s.status)).map((s) => s.runId)
    )
    for (let i = snapshot.events.length - 1; i >= 0 && latest.size < 3 && completed.size; i--) {
      const { runId, type } = snapshot.events[i]
      if (type === 'done' && completed.delete(runId)) {
        latest.add(runId)
      }
    }
  }
  const names = new Map(snapshot.projects.map((p) => [p.id, p.name]))
  const scopes = new Map(
    snapshot.workspaces.map((w) => {
      const root = w.projectId && names.get(w.projectId)
      return [
        w.id,
        root && (w.id !== w.projectId || root !== w.name) ? `${root} / ${w.name}` : w.name
      ]
    })
  )
  for (const session of sessions) {
    const { id, runId, title, queue, workspaceId } = session
    const status =
      session.status !== 'approval' && queue.paused && queue.items.length
        ? 'paused'
        : session.status
    if (!runId || (recent(status) && !latest.has(runId))) {
      continue
    }
    items.push({ sessionId: id, runId, title, scope: scopes.get(workspaceId) ?? '', status })
  }
  return { hostId, hostName, items }
}

function usePeerTasks(aliases: string[], open: boolean) {
  const [data, setData] = useState<Map<string, (Attention & { latency: number }) | null>>(new Map())
  useEffect(() => {
    let live = true
    const timers = new Map<string, number>()
    const failures = new Map<string, number>()
    async function poll(alias: string) {
      const started = performance.now()
      const tasks = await window.nexus.attention(alias).catch(() => null)
      if (!live) {
        return
      }
      const latency = Math.round(performance.now() - started)
      setData((current) => new Map(current).set(alias, tasks && { ...tasks, latency }))
      const retries = tasks ? 0 : Math.min(4, (failures.get(alias) ?? 0) + 1)
      failures.set(alias, retries)
      const interval = retries ? Math.min(60000, 4000 * 2 ** retries) : open ? 2000 : 8000
      timers.set(
        alias,
        window.setTimeout(() => void poll(alias), interval)
      )
    }
    for (const host of aliases) {
      void poll(host)
    }
    return () => {
      live = false
      timers.forEach((id) => window.clearTimeout(id))
    }
  }, [aliases, open])
  return data
}

export type HostEntry = {
  alias: string
  tasks?: (Attention & { latency?: number }) | null
  paused?: boolean
}
export type TaskLink = Task & { alias: string; hostId: string }

export function useAttention(
  alias: string,
  hosts: PeerEntry[],
  snapshot: Snapshot | undefined,
  failure: string,
  open: boolean
) {
  const others = useMemo(
    () => [{ name: '', paused: false }, ...hosts].filter((peer) => peer.name !== alias),
    [alias, hosts]
  )
  const online = useMemo(() => others.filter((p) => !p.paused).map((p) => p.name), [others])
  const peers = usePeerTasks(online, open)
  const active = useMemo(
    () => (failure ? null : snapshot && focusedHost(snapshot, open)),
    [failure, snapshot, open]
  )
  const entries: HostEntry[] = [
    { alias, tasks: active },
    ...others.map(({ name, paused }) => ({
      alias: name,
      paused,
      tasks: paused ? null : peers.get(name)
    }))
  ]
  const [ignored, setIgnored] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem('ignoredRecoveries') ?? '[]'))
    } catch {
      return new Set()
    }
  })
  const key = (item: TaskLink) => `${item.hostId}.${item.runId}`
  function dismiss(item: TaskLink) {
    const values = [...ignored, key(item)].slice(-100)
    setIgnored(new Set(values))
    localStorage.setItem('ignoredRecoveries', JSON.stringify(values))
  }

  const pending: TaskLink[] = []
  const running: TaskLink[] = []
  const completed: TaskLink[] = []
  const seen = new Set<string>()
  for (const { alias: name, tasks } of entries) {
    if (!tasks || seen.has(tasks.hostId)) {
      continue
    }
    seen.add(tasks.hostId)
    for (const task of tasks.items) {
      const item = { ...task, hostId: tasks.hostId, alias: name }
      if (recent(task.status)) {
        completed.push(item)
      } else if (task.status === 'running' || task.status === 'stopping') {
        running.push(item)
      } else if (
        !ignored.has(key(item)) ||
        task.status === 'approval' ||
        task.status === 'paused'
      ) {
        pending.push(item)
      }
    }
  }
  return { entries, pending, running, completed, dismiss }
}

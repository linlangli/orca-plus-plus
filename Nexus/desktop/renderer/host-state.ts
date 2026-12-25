import { combine, remember } from './host-navigation'
import type { PeerEntry } from '../../protocol/peers'
import { useEffect, useRef, useState } from 'react'
import type { Snapshot } from '../../protocol'
import type { Destination } from './host-picker'
import { busy, explain } from './session-state'

export function useHost(alias: string, seed?: Snapshot) {
  const [hosts, setHosts] = useState<PeerEntry[]>([])
  const [snapshot, setSnapshot] = useState<Snapshot | undefined>(seed)
  const [failure, setFailure] = useState('')
  const [sync, setSync] = useState(0)
  const confirmed = useRef(0)
  const previous = useRef<Snapshot | undefined>(seed)
  useEffect(() => {
    confirmed.current ||= Date.now()
    let live = true
    let timer: number
    let errors = 0
    let polling = false
    async function poll() {
      if (polling || !live) {
        return
      }
      polling = true
      window.clearTimeout(timer)
      let next = 1500
      try {
        const last = previous.current
        let data = await window.nexus.snapshot(
          last?.events.at(-1)?.sequence,
          last?.hostId,
          last?.hasMore ? undefined : last?.revision
        )
        const reset =
          last &&
          data &&
          (last.hostId !== data.hostId ||
            last.revision.split('.')[0] !== data.revision.split('.')[0])
        if (live && reset && last.events.length) {
          data = await window.nexus.snapshot()
        }
        if (!live) {
          return
        }
        if (data) {
          previous.current = combine(reset ? undefined : last, data)
          remember(alias, previous.current)
          setSnapshot(previous.current)
        }
        errors = 0
        confirmed.current = Date.now()
        setFailure('')
        const state = previous.current
        next = state?.hasMore ? 0 : state?.sessions.some(busy) ? 300 : 1200
        if (next === 300 && data?.events.some((event) => event.type === 'delta')) {
          next = alias ? 200 : 90
        }
      } catch (error) {
        if (live) {
          next = Math.min(12000, 1500 * 2 ** Math.min(errors++, 3))
          const reason = explain(error)
          const cached = alias && previous.current && reason.includes('远程连接中断')
          if (alias && !cached) {
            remember(alias)
            previous.current = undefined
            setSnapshot(undefined)
          }
          setFailure(
            cached
              ? `连接中断 · 显示 ${new Date(confirmed.current).toLocaleTimeString()} 的只读快照，正在重连…`
              : reason
          )
        }
      }
      polling = false
      if (live) {
        if (document.hidden && next > 0) {
          next = Math.max(3000, next)
        }
        timer = window.setTimeout(() => void poll(), next)
      }
    }
    function resume() {
      if (!document.hidden) {
        void poll()
      }
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    void poll()
    return () => {
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
      live = false
      clearTimeout(timer)
    }
  }, [alias, sync])
  const reloadHosts = () =>
    void window.nexus
      .hosts()
      .then((names) =>
        setHosts((last) =>
          names.length === last.length &&
          names.every(
            (peer, index) => peer.name === last[index].name && peer.paused === last[index].paused
          )
            ? last
            : names
        )
      )
      .catch(() => setHosts([]))
  useEffect(reloadHosts, [])
  return { hosts, snapshot, failure, reloadHosts, refresh: () => setSync((n) => n + 1) }
}

export function useSessions(snapshot?: Snapshot, target?: Destination) {
  const [opening, setOpening] = useState<string>()
  const [chosen, setChosen] = useState<{ id: string; closed: boolean }>()
  const [jump, setJump] = useState<{ id: string; sequence: number }>()
  const selectedKey = `selected.${snapshot?.hostId}`
  const sessions = snapshot?.sessions ?? []
  const requested = !chosen && target
  const selectedId = chosen?.id ?? target?.sessionId ?? localStorage.getItem(selectedKey)
  const match = sessions.find((s) => s.id === selectedId)
  const session = requested
    ? requested.hostId === snapshot?.hostId
      ? match
      : undefined
    : (match ?? sessions[0])
  const empty =
    !!session &&
    !requested &&
    session.id === selectedId &&
    (chosen?.closed ?? localStorage.getItem(`${selectedKey}.closed`) === session.id)
  function closeLast(id: string) {
    setOpening(undefined)
    setChosen({ id, closed: true })
    setJump(undefined)
  }
  function choose(id: string, sequence?: number) {
    setOpening(undefined)
    setChosen({ id, closed: false })
    setJump(sequence ? { id, sequence } : undefined)
  }
  const id = session?.id
  const workspaceId = session?.workspaceId
  useEffect(() => {
    if (id && workspaceId) {
      localStorage.setItem(selectedKey, id)
      if (empty) {
        localStorage.setItem(`${selectedKey}.closed`, id)
      } else {
        localStorage.removeItem(`${selectedKey}.closed`)
      }
      localStorage.setItem(`${selectedKey}.${workspaceId}`, id)
    }
  }, [id, workspaceId, selectedKey, empty])
  function openWorkspace(workspaceId: string) {
    const items = sessions.filter((s) => s.workspaceId === workspaceId)
    const saved = localStorage.getItem(`${selectedKey}.${workspaceId}`)
    const target =
      items.find((s) => s.status === 'approval') ?? items.find((s) => s.id === saved) ?? items[0]
    if (target) {
      choose(target.id)
    }
  }
  return {
    session,
    opening,
    setOpening,
    choose,
    openWorkspace,
    empty,
    closeLast,
    jump: jump?.id === session?.id ? jump : undefined
  }
}

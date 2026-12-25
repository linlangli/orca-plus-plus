import { useEffect, useRef, useState } from 'react'
import type { Snapshot } from '../../protocol'
import type { Destination } from './host-picker'
import { busy, explain } from './session-state'

export function useHost(alias: string) {
  const [hosts, setHosts] = useState<string[]>([])
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [failure, setFailure] = useState('')
  const [sync, setSync] = useState(0)
  const previous = useRef<Snapshot | undefined>(undefined)
  useEffect(() => {
    let live = true
    let timer: number
    async function poll() {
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
          const history = !reset && last?.hostId === data.hostId ? last.events : []
          const combined = data.events.length ? history.concat(data.events) : history
          previous.current = { ...data, events: combined }
          setSnapshot(previous.current)
        }
        setFailure('')
        const state = previous.current
        next = state?.hasMore ? 0 : state?.sessions.some(busy) ? 300 : 1200
        if (next === 300 && data?.events.some((event) => event.type === 'delta')) {
          next = alias ? 200 : 90
        }
      } catch (error) {
        if (live) {
          if (alias) {
            previous.current = undefined
            setSnapshot(undefined)
          }
          setFailure(explain(error))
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
  }, [alias, sync])
  const reloadHosts = () =>
    void window.nexus
      .hosts()
      .then((names) =>
        setHosts((last) =>
          names.length === last.length && names.every((name, index) => name === last[index])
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

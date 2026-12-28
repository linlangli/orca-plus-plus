import { appendEvents, cacheable } from './event-pages'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '@/components/ui/button'
import type { Snapshot } from '../../protocol'
import type { Destination } from './host-picker'
import { explain } from './session-state'

const recent = new Map<string, Snapshot>()
export function remember(alias: string, state?: Snapshot) {
  recent.delete(alias)
  if (state && cacheable(state.events)) {
    recent.set(alias, state)
    if (recent.size > 3) {
      recent.delete(recent.keys().next().value ?? '')
    }
  }
}
export function combine(last: Snapshot | undefined, data: Snapshot) {
  if (
    !last ||
    last.hostId !== data.hostId ||
    last.revision.split('.')[0] !== data.revision.split('.')[0]
  ) {
    return data
  }
  return { ...data, events: appendEvents(last.events, data.events) }
}
type Route = { alias: string; target?: Destination; seed?: Snapshot }
export function useHostNavigation(initial: string) {
  const [route, navigate] = useState<Route>({ alias: initial })
  const [pending, setPending] = useState<string>()
  const [error, fail] = useState('')
  const sequence = useRef(0)
  function cancel() {
    sequence.current++
    setPending(undefined)
    fail('')
  }
  async function switchTo(name: string, target?: Destination) {
    const ticket = ++sequence.current
    setPending(name || '本机')
    fail('')
    try {
      const last = recent.get(name)
      const after = last?.events.at(-1)?.sequence
      const data = await window.nexus.previewHost(
        name,
        after,
        last?.hostId,
        last?.hasMore ? undefined : last?.revision
      )
      if (ticket !== sequence.current) {
        return
      }
      const reset =
        last &&
        data &&
        last.hostId === data.hostId &&
        last.revision.split('.')[0] !== data.revision.split('.')[0]
      const seed =
        reset && after ? await window.nexus.previewHost(name) : data ? combine(last, data) : last
      if (ticket !== sequence.current) {
        return
      }
      if (
        !seed ||
        (target &&
          (seed.hostId !== target.hostId || !seed.sessions.some((s) => s.id === target.sessionId)))
      ) {
        throw new Error('目标主机或会话已变化，请重新选择')
      }
      localStorage.setItem('activeHost', name)
      flushSync(() => {
        window.nexus.selectHost(name)
        navigate({ alias: name, target, seed })
        setPending(undefined)
      })
    } catch (e) {
      if (ticket === sequence.current) {
        remember(name)
        setPending(undefined)
        fail(`无法切换到 ${name || '本机'} · ${explain(e)}`)
      }
    }
  }
  const notice =
    pending || error ? (
      <div
        role={error ? 'alert' : 'status'}
        className="fixed top-12 left-1/2 z-50 flex max-w-md -translate-x-1/2 items-center gap-2 rounded-xl bg-popover px-3 py-2 text-xs text-popover-foreground shadow-floating"
      >
        {error || `正在连接 ${pending}`}
        <Button size="xs" variant="ghost" onClick={cancel}>
          {error ? '关闭' : '取消'}
        </Button>
      </div>
    ) : null
  return { route, switchTo, notice }
}

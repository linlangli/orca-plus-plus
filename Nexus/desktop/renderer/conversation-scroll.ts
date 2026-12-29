import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'

import type { Snapshot } from '../../protocol'
import { transcriptWindow } from './transcript-window'

const nearEnd = (node: HTMLElement) => node.scrollHeight - node.scrollTop - node.clientHeight < 48

export function useConversationScroll(
  position: string,
  syncing: boolean,
  events: Snapshot['events'],
  jump?: { sequence: number }
) {
  const scroll = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const recordPosition = useRef<() => void>(undefined)
  const inspect = useCallback(() => {
    // Re-evaluate the new height before resize-follow can scroll past the expanded group.
    follow.current = false
    window.requestAnimationFrame(() => recordPosition.current?.())
  }, [])
  const [selection, setSelection] = useState<{ from?: number; jump?: typeof jump }>(() => ({
    from: Number(localStorage.getItem(position)?.split(':')[1]) || undefined
  }))
  const target = jump && jump !== selection.jump && !syncing ? jump.sequence : selection.from
  const { visible, previous, next } = useMemo(
    () => transcriptWindow(events, target),
    [events, target]
  )
  const first = visible[0]?.sequence
  const range = useRef({ first, next, jump })
  const anchor = useRef<{ node: Element; top: number } | undefined>(undefined)
  useLayoutEffect(() => {
    range.current = { first, next, jump }
    if (anchor.current && scroll.current) {
      const { node, top } = anchor.current
      if (node.isConnected) {
        scroll.current.scrollTop += node.getBoundingClientRect().top - top
      }
      anchor.current = undefined
    } else if (follow.current && scroll.current) {
      scroll.current.scrollTop = scroll.current.scrollHeight
    }
  }, [first, next, jump])
  const [scrolled, setScrolled] = useState(false)
  useLayoutEffect(() => {
    const el = scroll.current
    const body = content.current
    if (!el || !body) {
      return
    }
    const saved = localStorage.getItem(position)
    if (!syncing && saved !== null) {
      el.scrollTop = Number(saved.split(':')[0])
    }
    follow.current = syncing || saved === null || (range.current.next === undefined && nearEnd(el))
    setScrolled(!follow.current)
    const pin = () => {
      if (follow.current && el.clientHeight) {
        el.scrollTop = el.scrollHeight
      }
    }
    pin()
    const resize = new ResizeObserver(pin)
    resize.observe(el)
    resize.observe(body)
    let savedTop = saved
    let pending: string | null | undefined
    let timer: number | undefined
    function save() {
      if (pending === undefined) {
        return
      }
      const top = pending
      pending = undefined
      if (top === savedTop) {
        return
      }
      try {
        if (top === null) {
          localStorage.removeItem(position)
        } else {
          localStorage.setItem(position, top)
        }
        savedTop = top
      } catch {
        // Reading history should still work when storage is full.
      }
    }
    function onScroll() {
      if (!el || !el.clientHeight) {
        return
      }
      follow.current = range.current.next === undefined && nearEnd(el)
      setScrolled(!follow.current)
      if (syncing) {
        return
      }
      const from = follow.current ? undefined : range.current.first
      const key = range.current.jump
      setSelection((prev) => (prev.from === from && prev.jump === key ? prev : { from, jump: key }))
      pending = follow.current ? null : `${el.scrollTop}:${range.current.first ?? ''}`
      window.clearTimeout(timer)
      timer = window.setTimeout(save, 120)
    }
    recordPosition.current = onScroll
    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', save)
    return () => {
      recordPosition.current = undefined
      resize.disconnect()
      el.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', save)
      window.clearTimeout(timer)
      save()
    }
  }, [position, syncing])
  useLayoutEffect(() => {
    if (!jump || syncing) {
      return
    }
    const { next } = range.current
    const node = scroll.current?.querySelector<HTMLElement>(`[data-sequence="${jump.sequence}"]`)
    if (!node) {
      return
    }
    follow.current = false
    node.scrollIntoView({ block: 'center' })
    node.classList.add('located')
    setScrolled(next !== undefined || (!!scroll.current && !nearEnd(scroll.current)))
    return () => node.classList.remove('located')
  }, [jump, syncing])
  function showPage(sequence: number) {
    const node = scroll.current?.querySelector(
      `[data-sequence="${Math.max(sequence, first ?? 0)}"]`
    )
    if (node) {
      anchor.current = { node, top: node.getBoundingClientRect().top }
    }
    follow.current = false
    setScrolled(true)
    setSelection({ from: sequence, jump })
  }
  function latest() {
    setSelection({ jump })
    follow.current = true
    setScrolled(false)
    if (scroll.current) {
      scroll.current.scrollTop = scroll.current.scrollHeight
    }
  }
  return { scroll, content, scrolled, latest, inspect, visible, previous, next, showPage }
}

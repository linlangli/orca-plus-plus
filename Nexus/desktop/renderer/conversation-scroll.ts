import { useLayoutEffect, useRef, useState } from 'react'

const nearEnd = (node: HTMLElement) => node.scrollHeight - node.scrollTop - node.clientHeight < 48

export function useConversationScroll(
  position: string,
  syncing: boolean,
  jump?: { sequence: number }
) {
  const scroll = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const [scrolled, setScrolled] = useState(false)
  useLayoutEffect(() => {
    const el = scroll.current
    const body = content.current
    if (!el || !body) {
      return
    }
    const saved = localStorage.getItem(position)
    if (!syncing && saved !== null) {
      el.scrollTop = Number(saved)
    }
    follow.current = syncing || saved === null || nearEnd(el)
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
    let pending: number | undefined
    let timer: number | undefined
    function save() {
      if (pending === undefined) {
        return
      }
      const top = pending < 0 ? null : String(pending)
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
      follow.current = nearEnd(el)
      setScrolled(!follow.current)
      if (syncing) {
        return
      }
      pending = follow.current ? -1 : el.scrollTop
      window.clearTimeout(timer)
      timer = window.setTimeout(save, 120)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', save)
    return () => {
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
    const node = scroll.current?.querySelector<HTMLElement>(`[data-sequence="${jump.sequence}"]`)
    if (!node) {
      return
    }
    follow.current = false
    node.scrollIntoView({ block: 'center' })
    node.classList.add('located')
    setScrolled(scroll.current ? !nearEnd(scroll.current) : false)
    return () => node.classList.remove('located')
  }, [jump, syncing])
  function latest() {
    follow.current = true
    setScrolled(false)
    if (scroll.current) {
      scroll.current.scrollTop = scroll.current.scrollHeight
    }
  }
  return { scroll, content, scrolled, latest }
}

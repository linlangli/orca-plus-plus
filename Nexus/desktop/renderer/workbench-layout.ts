import { useEffect, useState } from 'react'
const narrow = matchMedia('(width < 1000px)')
export function useWorkbenchLayout() {
  const [show, setShow] = useState(() => localStorage.getItem('sidebar') !== 'hidden')
  useEffect(() => {
    localStorage.setItem('sidebar', show ? 'open' : 'hidden')
  }, [show])
  const [small, setSmall] = useState(narrow.matches)
  useEffect(() => {
    const update = () => setSmall(narrow.matches)
    narrow.addEventListener('change', update)
    return () => narrow.removeEventListener('change', update)
  }, [])
  const [search, setSearch] = useState(false)
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.isComposing ||
        e.altKey ||
        e.shiftKey ||
        e.key.toLowerCase() !== 'k' ||
        e.defaultPrevented
      ) {
        return
      }
      if (
        (navigator.platform.startsWith('Mac') ? e.metaKey : e.ctrlKey) &&
        !document.querySelector('[role="dialog"],dialog[open]')
      ) {
        e.preventDefault()
        setSearch(true)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])

  return { show, setShow, small, search, setSearch }
}

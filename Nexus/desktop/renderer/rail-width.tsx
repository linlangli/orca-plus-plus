import { useEffect, useState, useRef } from 'react'
function maximum(right: boolean) {
  if (!right) {
    return Math.min(440, Math.floor(window.innerWidth * 0.32))
  }
  const reserve =
    window.innerWidth < 1000 ? 360 : Math.min(440, Math.floor(window.innerWidth * 0.32)) + 360
  return Math.max(320, Math.min(window.innerWidth - reserve, Math.floor(window.innerWidth * 0.56)))
}
export function useRailWidth(right = false) {
  const key = right ? 'inspector.width' : 'sidebar.width'
  const minimum = right ? 320 : 192
  const initial = right ? Math.round(window.innerWidth * 0.35) : 240
  const direction = right ? -1 : 1
  function clamp(width: number) {
    return Math.max(minimum, Math.min(width, maximum(right)))
  }

  const [preferred, setPreferred] = useState(() => Number(localStorage.getItem(key)) || initial)
  const [max, setMax] = useState(() => maximum(right))
  const offset = useRef(0)
  const width = Math.min(max, Math.max(minimum, preferred))
  useEffect(() => {
    const resize = () => setMax(maximum(right))
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [right])
  function save(value: number) {
    const next = clamp(value)
    setPreferred(next)
    localStorage.setItem(key, String(next))
  }
  const handle = (
    <div
      role="separator"
      aria-label={right ? '调整右栏宽度' : '调整侧栏宽度'}
      aria-orientation="vertical"
      aria-valuemin={minimum}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={0}
      title="拖动调整侧栏宽度，双击恢复默认"
      className={`absolute inset-y-0 ${right ? '-left-1' : '-right-1'} z-10 flex w-2 touch-none cursor-col-resize justify-center outline-none after:w-0.5 focus-visible:after:bg-ring`}
      onPointerDown={(e) => {
        if (e.button !== 0) {
          return
        }
        offset.current = width - direction * e.clientX
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          setPreferred(clamp(direction * e.clientX + offset.current))
        }
      }}
      onLostPointerCapture={() => save(width)}
      onDoubleClick={() => save(initial)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          save(width + direction * (e.key === 'ArrowLeft' ? -8 : 8))
        } else if (e.key === 'Home' || e.key === 'End') {
          e.preventDefault()
          save(e.key === 'Home' ? minimum : max)
        }
      }}
    />
  )
  return { width, handle }
}

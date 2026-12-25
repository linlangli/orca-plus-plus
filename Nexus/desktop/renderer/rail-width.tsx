import { useEffect, useState, useRef } from 'react'
const key = 'sidebar.width'
const minimum = 192
function maximum() {
  return Math.min(440, Math.floor(window.innerWidth * 0.32))
}
function clamp(width: number) {
  return Math.max(minimum, Math.min(width, maximum()))
}
export function useRailWidth() {
  const [preferred, setPreferred] = useState(() => Number(localStorage.getItem(key)) || 240)
  const [max, setMax] = useState(maximum)
  const offset = useRef(0)
  const width = Math.min(max, Math.max(minimum, preferred))
  useEffect(() => {
    const resize = () => setMax(maximum())
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  function save(value: number) {
    const next = clamp(value)
    setPreferred(next)
    localStorage.setItem(key, String(next))
  }
  const handle = (
    <div
      role="separator"
      aria-label="调整侧栏宽度"
      aria-orientation="vertical"
      aria-valuemin={minimum}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={0}
      title="拖动调整侧栏宽度，双击恢复默认"
      className="absolute inset-y-0 -right-1 z-10 flex w-2 touch-none cursor-col-resize justify-center outline-none after:w-0.5 hover:after:bg-ring/60 focus-visible:after:bg-ring active:after:bg-ring"
      onPointerDown={(e) => {
        if (e.button !== 0) {
          return
        }
        offset.current = width - e.clientX
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          setPreferred(clamp(e.clientX + offset.current))
        }
      }}
      onLostPointerCapture={() => save(width)}
      onDoubleClick={() => save(240)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          save(width + (e.key === 'ArrowLeft' ? -8 : 8))
        } else if (e.key === 'Home' || e.key === 'End') {
          e.preventDefault()
          save(e.key === 'Home' ? minimum : max)
        }
      }}
    />
  )
  return { width, handle }
}

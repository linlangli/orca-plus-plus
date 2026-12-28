import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import type { Session } from '../../protocol'

export type Preview = NonNullable<Session['previews']>[number]

export function Elapsed({ elapsed }: { elapsed: number }) {
  const [extra, tick] = useState(0)
  useEffect(() => {
    const start = Date.now()
    tick(0)
    const timer = window.setInterval(() => tick(Date.now() - start), 1000)
    return () => window.clearInterval(timer)
  }, [elapsed])
  return <span>{Math.floor((elapsed + extra) / 1000)} s</span>
}

export function CommandPreview({ preview, expanded }: { preview: Preview; expanded: boolean }) {
  const el = useRef<HTMLPreElement>(null)
  const follow = useRef(true)
  useLayoutEffect(() => {
    if (el.current && follow.current) {
      el.current.scrollTop = el.current.scrollHeight
    }
  }, [preview.output, expanded])
  if (!preview.output && !preview.cut) {
    return null
  }
  return expanded ? (
    <div className="mx-3 mb-2">
      <div className="mb-1 text-2xs text-muted-foreground">
        {preview.cut
          ? '预览已达上限，等待最终输出'
          : preview.partial
            ? '实时输出 · 最近日志'
            : '实时输出'}
      </div>
      <pre
        ref={el}
        onScroll={(e) => {
          const node = e.currentTarget
          follow.current = node.scrollHeight - node.clientHeight - node.scrollTop < 20
        }}
        className="max-h-40 overflow-auto rounded-lg bg-background px-3 py-2 font-mono text-chat-code leading-5 whitespace-pre-wrap break-all select-text"
      >
        {preview.output}
      </pre>
    </div>
  ) : (
    <div className="truncate pr-4 pb-1.5 pl-9 font-mono text-2xs text-muted-foreground">
      {preview.cut ? '预览已达上限' : preview.output.trimEnd().split('\n').at(-1)}
    </div>
  )
}

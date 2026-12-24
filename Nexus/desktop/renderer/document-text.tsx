import { useEffect, useRef, type ReactNode } from 'react'
import { citationLines } from '../../protocol/citations'
import { CitationSelection, type CitationSource } from './citation-selection'
import { createTextRowKey } from './text-row-key'

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="m-auto max-w-full px-6 py-4 text-center text-xs leading-5 text-muted-foreground wrap-anywhere"
    >
      {children}
    </p>
  )
}

export function DocumentText({
  content,
  diff,
  source,
  target
}: {
  content: string
  diff: boolean
  source?: CitationSource
  target?: { line?: number; column?: number }
}) {
  const pre = useRef<HTMLPreElement>(null)
  const selected = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    selected.current?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [target?.line, target?.column])
  if (!content) {
    return <Notice>{diff ? '预览中没有可见的文本差异' : '空文件'}</Notice>
  }
  const lines = citationLines(content)
  const rowKey = createTextRowKey()
  const line = Math.min(target?.line ?? 0, lines.length)
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto py-2">
        <pre ref={pre} className="w-max min-w-full select-text font-mono text-xs leading-5">
          {lines.map((text, index) => {
            const lineNumber = index + 1
            const address = rowKey(text)
            if (diff) {
              const color = text.startsWith('+')
                ? 'bg-(--diff-added-background) text-(--diff-added)'
                : text.startsWith('-')
                  ? 'bg-(--diff-removed-background) text-(--diff-removed)'
                  : text.startsWith('@@')
                    ? 'bg-muted text-muted-foreground'
                    : ''
              return (
                <span
                  className={`block min-h-5 px-3 ${color}`}
                  data-cite-line={lineNumber}
                  key={address}
                >
                  {text}
                </span>
              )
            }
            const active = lineNumber === line
            const offset = Math.min(Math.max(0, (target?.column ?? 1) - 1), text.length)
            return (
              <span
                data-cite-line={lineNumber}
                key={address}
                className={`block min-h-5 pr-3 ${active ? 'bg-accent' : ''}`}
              >
                <span
                  aria-hidden
                  className="mr-3 inline-block w-10 text-right text-muted-foreground tabular-nums select-none"
                >
                  {lineNumber}
                </span>
                {active ? (
                  <>
                    {text.slice(0, offset)}
                    <span ref={selected} className="border-l-2 border-ring">
                      {text.slice(offset, offset + 1)}
                    </span>
                    {text.slice(offset + 1)}
                  </>
                ) : (
                  text
                )}
              </span>
            )
          })}
        </pre>
      </div>
      {source && <CitationSelection pre={pre} source={source} />}
    </div>
  )
}

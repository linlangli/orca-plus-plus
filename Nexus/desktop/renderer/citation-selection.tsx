import { useEffect, useState, type RefObject } from 'react'
import { CornerDownRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { CitationDocument, LineRange } from '../../protocol/citations'
import { useCitations } from './citations'

export type CitationSource = { path: string; file: CitationDocument }

function selectionRange(pre: HTMLElement): LineRange | undefined {
  const selection = window.getSelection()
  if (!selection || !selection.rangeCount || selection.isCollapsed) {
    return
  }
  const range = selection.getRangeAt(0)
  if (!pre.contains(range.commonAncestorContainer)) {
    return
  }
  function line(node: Node, offset: number, end: boolean) {
    if (node === pre) {
      return offset + (end ? 0 : 1)
    }
    const parent = node instanceof Element ? node : node.parentElement
    const row = parent?.closest<HTMLElement>('[data-cite-line]')
    if (!row) {
      return 0
    }
    const number = Number(row.dataset.citeLine)
    return end && offset === 0 && !node.previousSibling ? number - 1 : number
  }
  const start = line(range.startContainer, range.startOffset, false)
  const end = line(range.endContainer, range.endOffset, true)
  return start > 0 && end >= start ? { start, end } : undefined
}

export function CitationSelection({
  pre,
  source
}: {
  pre: RefObject<HTMLPreElement | null>
  source: CitationSource
}) {
  const { select } = useCitations()
  const [range, setRange] = useState<LineRange>()
  useEffect(() => {
    const update = () => setRange(pre.current ? selectionRange(pre.current) : undefined)
    document.addEventListener('selectionchange', update)
    return () => document.removeEventListener('selectionchange', update)
  }, [pre])
  if (!range || !select) {
    return null
  }
  return (
    <Button
      variant="secondary"
      size="sm"
      className="absolute top-1 right-3 gap-1 rounded-lg bg-popover text-xs font-normal text-popover-foreground shadow-floating"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        select(source.path, source.file, range)
        window.getSelection()?.removeAllRanges()
      }}
    >
      <CornerDownRight className="size-3.5" />
      引用所选代码
    </Button>
  )
}

import { lazy, Suspense, useEffect, useState } from 'react'
import * as Popover from 'radix-ui/popover'
import { FileText, FileDiff, Paperclip, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { handleImeOverlayEscape } from '@/lib/text-input/ime/ime-overlay-escape'
import { citationLabel, citationText, type Citation } from '../../protocol/citations'
import { explain } from './session-state'

const CitationPicker = lazy(() => import('./citation-picker'))
const panel =
  'z-50 max-w-[90vw] overflow-hidden rounded-xl border border-floating-border bg-popover text-popover-foreground shadow-floating'

export function AddCitation({
  hostId,
  workspaceId,
  select,
  disabled
}: {
  hostId: string
  workspaceId: string
  select: (path: string) => void
  disabled: boolean
}) {
  const [open, show] = useState(false)
  return (
    <Popover.Root open={open} onOpenChange={show}>
      <Popover.Trigger asChild>
        <Button
          aria-label="引用文件"
          title="引用文件"
          size="icon-sm"
          variant="ghost"
          disabled={disabled}
          className="shrink-0 text-muted-foreground"
        >
          <Paperclip className="size-4" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          side="top"
          sideOffset={8}
          collisionPadding={12}
          aria-label="引用工作树文件"
          className={`${panel} w-80`}
          onEscapeKeyDown={handleImeOverlayEscape}
        >
          <Suspense fallback={<p className="p-3 text-xs text-muted-foreground">正在读取…</p>}>
            <CitationPicker
              hostId={hostId}
              workspaceId={workspaceId}
              select={(path) => {
                show(false)
                select(path)
              }}
            />
          </Suspense>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function Preview({ item }: { item: Citation }) {
  const [result, setResult] = useState<{ text?: string; error?: string }>({})
  useEffect(() => {
    let live = true
    void window.nexus
      .files(item.workspaceId, { kind: item.kind, path: item.path })
      .then((doc) => {
        if (doc.kind !== item.kind) {
          throw new Error('无法预览引用')
        }
        if (live) {
          setResult({ text: citationText(doc, item) })
        }
      })
      .catch((error) => {
        if (live) {
          setResult({ error: explain(error) })
        }
      })
    return () => {
      live = false
    }
  }, [item])
  return (
    <div className="p-3 text-xs">
      <p className="mb-2 font-mono break-all">{citationLabel(item)}</p>
      {result.error ? (
        <p role="alert" className="text-destructive">
          {result.error}
        </p>
      ) : (
        <pre className="max-h-56 overflow-auto rounded-md bg-muted p-2 font-mono leading-5 whitespace-pre-wrap wrap-anywhere select-text">
          {result.text ?? '正在核对版本…'}
        </pre>
      )}
    </div>
  )
}

export function CitationChip({ item, remove }: { item: Citation; remove: () => void }) {
  const label = citationLabel(item)
  const Icon = item.kind === 'diff' ? FileDiff : FileText
  return (
    <span className="inline-flex max-w-full items-center rounded-lg bg-muted">
      <Popover.Root>
        <Popover.Trigger asChild>
          <Button
            size="xs"
            variant="ghost"
            className="min-w-0 gap-1.5 text-xs font-normal"
            title={label}
            aria-label={`预览 ${label}`}
          >
            <Icon className="size-3.5 text-muted-foreground" />
            <span className="truncate">{label.slice(label.lastIndexOf('/') + 1)}</span>
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            aria-label="引用预览"
            side="top"
            align="start"
            collisionPadding={12}
            sideOffset={6}
            className={`${panel} w-96`}
          >
            <Preview item={item} />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <Button
        size="icon-sm"
        className="mr-0.5 size-5 text-muted-foreground"
        variant="ghost"
        aria-label={`移除 ${label}`}
        onClick={remove}
      >
        <X className="size-3" />
      </Button>
    </span>
  )
}

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { DialogTrigger } from 'radix-ui/dialog'
import { ImageIcon, ImageOff, Maximize2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { createTextRowKey } from './text-row-key'
import { explain } from './session-state'

export const ImageWorkspace = createContext<string | undefined>(undefined)

function Picture({
  src,
  label,
  small = false,
  onError
}: {
  src: string
  label: string
  small?: boolean
  onError?: () => void
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          aria-label={`放大查看 ${label}`}
          className="group/image relative h-auto max-w-full cursor-zoom-in overflow-hidden rounded-lg p-0 align-middle"
        >
          <img
            alt={label}
            src={src}
            decoding="async"
            onError={onError}
            className={small ? 'size-20 object-cover' : 'max-h-80 max-w-full object-contain'}
          />
          <span className="absolute right-2 bottom-2 rounded-md bg-background/90 p-1 text-foreground opacity-0 transition-opacity group-hover/image:opacity-100 group-focus-visible/image:opacity-100">
            <Maximize2 className="size-3.5" />
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent
        surface="media"
        aria-describedby={undefined}
        className="place-items-center text-white"
      >
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <img alt={label} src={src} className="max-h-[90dvh] max-w-[94vw] object-contain" />
      </DialogContent>
    </Dialog>
  )
}

function LocalImage({
  path,
  label,
  workspace
}: {
  path: string
  label: string
  workspace: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [src, setSrc] = useState<string>()
  const [failure, setFailure] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) {
      return
    }
    let disposed = false
    const observer = new IntersectionObserver(
      (entries) => {
        if (disposed || !entries.some((e) => e.isIntersecting)) {
          return
        }
        observer.disconnect()
        void window.nexus.replyImage(workspace, path).then(
          (url) => {
            if (!disposed) {
              setSrc(url)
            }
          },
          (reason) => {
            if (!disposed) {
              setFailure(explain(reason))
            }
          }
        )
      },
      { rootMargin: '320px' }
    )
    observer.observe(el)
    return () => {
      disposed = true
      observer.disconnect()
    }
  }, [workspace, path, attempt])
  return (
    <span ref={ref} className="my-1 inline-flex max-w-full flex-col items-start gap-1 align-middle">
      {failure ? (
        <span className="flex max-w-full items-center gap-2 text-xs text-muted-foreground">
          <ImageOff className="size-4 shrink-0" />
          <span className="min-w-0">
            <span className="block truncate text-foreground">{label}</span>
            <span>{failure}</span>
            <span className="block truncate select-text" title={path}>
              {path}
            </span>
          </span>
          <Button
            variant="ghost-muted"
            size="icon-sm"
            aria-label="重新加载图片"
            onClick={() => {
              setFailure('')
              setSrc(undefined)
              retry((n) => n + 1)
            }}
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </span>
      ) : src ? (
        <Picture src={src} label={label} onError={() => setFailure('图片无法解码')} />
      ) : (
        <span className="inline-flex max-w-full items-center gap-2 text-xs text-muted-foreground">
          <ImageIcon className="size-4 shrink-0" />
          <span className="truncate">{label}</span>
        </span>
      )}
    </span>
  )
}

export function ReplyImage({ path, alt }: { path: string; alt: string }) {
  const workspace = useContext(ImageWorkspace)
  const label = alt || path.split(/[/\\]/).at(-1) || '图片'
  if (
    !workspace ||
    path.length > 4096 ||
    /^(?!file:|[a-z]:[/\\])[a-z][a-z0-9+.-]*:|^[/\\]{2}/i.test(path)
  ) {
    return (
      <span
        title={path.slice(0, 4096)}
        className="inline-flex items-center gap-1 text-xs text-muted-foreground"
      >
        <ImageIcon className="size-3.5" />
        {alt || '图片'}
      </span>
    )
  }
  return <LocalImage key={workspace + path} path={path} label={label} workspace={workspace} />
}

export function SentImages({
  sessionId,
  runId,
  count
}: {
  sessionId: string
  runId: string
  count: number
}) {
  const [images, setImages] = useState<string[]>()
  useEffect(() => {
    let live = true
    void window.nexus.routing(sessionId, undefined, { attachmentsFor: runId }).then(
      (route) => {
        if (live) {
          setImages(route.images)
        }
      },
      () => {}
    )
    return () => {
      live = false
    }
  }, [sessionId, runId])
  if (!images?.length || images.length !== count) {
    return <span className="block text-xs text-muted-foreground">📎 图片 × {count}</span>
  }
  const imageKey = createTextRowKey()
  return (
    <span className="mt-2 flex flex-wrap gap-1.5">
      {images.map((url, i) => (
        <Picture key={imageKey(url.slice(-32))} small src={url} label={`附件 ${i + 1}`} />
      ))}
    </span>
  )
}

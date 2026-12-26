import { linkedSelectionText } from '@/components/native-chat/paste/native-chat-pasted-links'
import { useRef, useState, type ClipboardEvent } from 'react'
import { ImagePlus, LoaderCircle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { imageInputs } from '../../protocol'

async function prepare(file: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 20 * 1024 * 1024
  ) {
    throw new Error('请选择 20 MB 以内的 PNG、JPEG 或 WebP 图片')
  }
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('图片处理失败')
    }
    for (const size of [1600, 1280, 960, 720, 512]) {
      const scale = Math.min(1, size / Math.max(image.width, image.height))
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      const url = canvas.toDataURL('image/jpeg', 0.87)
      if (url.length <= 188000) {
        return url
      }
    }
    throw new Error('图片过大，请裁剪后再试')
  } finally {
    image.close()
  }
}
export function useImages(
  enabled: boolean,
  key: string,
  change: (s: string) => void,
  draft: string
) {
  const picker = useRef<HTMLInputElement>(null)
  const [urls, showUrls] = useState<string[]>(() => {
    try {
      return imageInputs.parse(JSON.parse(localStorage.getItem(key) ?? '[]'))
    } catch {
      return []
    }
  })
  function setUrls(next: string[]) {
    if (next.length) {
      localStorage.setItem(key, JSON.stringify(next))
    } else {
      localStorage.removeItem(key)
    }
    showUrls(next)
  }
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  async function add(files: File[]) {
    if (!files.length || loading) {
      return
    }
    if (!enabled) {
      setError('请在本机当前任务结束后添加图片')
      return
    }
    if (files.length === 1 && !files[0].type.startsWith('image/')) {
      const file = files[0]
      if (
        file.size > 24000 ||
        !/\.(txt|md|csv|json|log|ts|tsx|js|jsx|py|rs|go|java|html|css|xml|sql|yaml|yml)$/i.test(
          file.name
        )
      ) {
        setError('请添加图片或 24 KB 以内的文本文件')
        return
      }
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
        if (
          text.includes('\0') ||
          localStorage.getItem(key.replace(/^images\./, 'draft.')) !== (draft || null)
        ) {
          throw new Error('草稿或文件内容已变化')
        }
        change([draft, `附件 · ${file.name}\n${text}`].filter(Boolean).join('\n\n'))
      } catch {
        setError('无法导入，请检查文件编码和当前草稿')
      }
      return
    }
    if (files.length + urls.length > 4) {
      setError('每条消息最多添加 4 张图片')
      return
    }
    setLoading(true)
    setError('')
    try {
      const next: string[] = []
      for (const file of files) {
        next.push(await prepare(file))
      }
      setUrls(imageInputs.parse([...new Set([...urls, ...next])]))
    } catch {
      setError('图片格式、大小或草稿空间不足，请减少附件后重试')
    } finally {
      setLoading(false)
    }
  }
  function paste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const images = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'))
    if (images.length) {
      e.preventDefault()
      void add(images)
      return
    }
    const input = e.currentTarget
    const { selectionStart: start, selectionEnd: end } = input
    if (!input.readOnly && start < end) {
      const link = linkedSelectionText(
        input.value.slice(start, end),
        e.clipboardData.getData('text/plain')
      )
      if (link && input.value.length - (end - start) + link.length <= input.maxLength) {
        e.preventDefault()
        input.setRangeText(link, start, end, 'end')
        change(input.value)
      }
    }
  }
  return {
    urls,
    paste,
    add,
    loading,
    clear: () => {
      setUrls([])
      setError('')
    },
    button: enabled && (
      <>
        <input
          hidden
          ref={picker}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,.txt,.md,.csv,.json,.log,.ts,.tsx,.js,.jsx,.py,.rs,.go,.java,.html,.css,.xml,.sql,.yaml,.yml"
          onChange={(e) => {
            void add(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="添加图片"
          title="添加图片或将文本文件内容插入草稿"
          disabled={loading || urls.length >= 4}
          onClick={() => picker.current?.click()}
        >
          {loading ? <LoaderCircle className="animate-spin" /> : <ImagePlus />}
        </Button>
      </>
    ),
    previews: (
      <>
        {!!urls.length && (
          <div className="mb-2 flex gap-2">
            {urls.map((url, i) => (
              <button
                key={url}
                type="button"
                className="group relative"
                disabled={loading}
                aria-label={`移除图片 ${i + 1}`}
                onClick={() => {
                  setUrls(urls.filter((_, j) => i !== j))
                  setError('')
                }}
              >
                <img className="size-14 rounded-lg object-cover" src={url} alt={`图片 ${i + 1}`} />
                <X className="absolute top-0 right-0 size-4 rounded-full bg-background text-foreground" />
              </button>
            ))}
          </div>
        )}
        {error && (
          <button className="px-1 text-xs text-destructive" onClick={() => setError('')}>
            {error}
          </button>
        )}
      </>
    )
  }
}

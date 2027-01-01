import { useState, useRef } from 'react'
import { Upload, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { avatars } from '../../protocol/identity'
import { decodeLocalImage } from './local-image'

export function shortUid(uid: string) {
  return uid.slice(0, 8)
}
export function ProfileUid({ uid }: { uid: string }) {
  const [full, toggle] = useState(false)
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="select-text font-mono">UID {full ? uid : shortUid(uid)}</span>
      <button
        type="button"
        aria-expanded={full}
        className="hover:text-foreground"
        onClick={() => toggle(!full)}
      >
        {full ? '收起' : '查看完整 UID'}
      </button>
    </div>
  )
}

function initial(name: string) {
  return (
    new Intl.Segmenter().segment(name.trim()).containing(0)?.segment.toUpperCase() || (
      <UserRound className="size-4" />
    )
  )
}

export function ProfileAvatar({
  name,
  avatar,
  large = false
}: {
  name: string
  avatar: string
  large?: boolean
}) {
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-secondary text-secondary-foreground ${large ? 'size-14 text-xl' : 'size-8'}`}
    >
      {avatar.startsWith('data:') ? (
        <img className="size-full object-cover" alt="个人头像" src={avatar} />
      ) : (
        avatar || initial(name)
      )}
    </span>
  )
}

async function portrait(file: File) {
  const image = await decodeLocalImage(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 192
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('图片处理失败')
    }
    const side = Math.min(image.width, image.height)
    ctx.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      192,
      192
    )
    const photo = canvas.toDataURL('image/webp', 0.9)
    if (!photo.startsWith('data:image/webp;') || photo.length > 128000) {
      throw new Error('图片处理失败，请更换图片。')
    }
    return photo
  } finally {
    image.close()
  }
}

export function AvatarPicker({
  name,
  avatar,
  select,
  busy,
  setBusy,
  setError
}: {
  name: string
  avatar: string
  select: (value: string) => void
  busy: boolean
  setBusy: (busy: boolean) => void
  setError: (error: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  async function upload(file: File) {
    setBusy(true)
    setError('')
    try {
      select(await portrait(file))
    } catch (error) {
      setError(error instanceof Error ? error.message : '图片处理失败')
    } finally {
      setBusy(false)
    }
  }
  return (
    <fieldset disabled={busy} className="space-y-3">
      <legend className="mb-2">头像</legend>
      <div className="flex items-center gap-4">
        <ProfileAvatar large name={name} avatar={avatar} />
        <div className="space-y-1">
          <input
            hidden
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) {
                void upload(file)
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => input.current?.click()}
          >
            <Upload />
            上传图片
          </Button>
          <p className="text-2xs text-muted-foreground">PNG、JPEG 或 WebP，最大 20 MB</p>
        </div>
      </div>
      <div className="flex gap-2">
        {avatars.map((a) => (
          <Button
            key={a}
            type="button"
            variant={a === avatar ? 'secondary' : 'ghost'}
            size="icon"
            aria-pressed={a === avatar}
            aria-label={a || '使用名称首字'}
            onClick={() => {
              select(a)
              setError('')
            }}
          >
            {a || initial(name)}
          </Button>
        ))}
      </div>
    </fieldset>
  )
}

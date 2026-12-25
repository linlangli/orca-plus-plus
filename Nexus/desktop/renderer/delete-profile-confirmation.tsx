import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'

export function DeleteProfileConfirmation({
  profile,
  name,
  deleting,
  cancel,
  confirm
}: {
  profile: string
  name: string
  deleting: boolean
  cancel: () => void
  confirm: () => Promise<void>
}) {
  const [items, setItems] = useState<{ title: string; queued: number }[] | null>()
  useEffect(() => {
    let live = true
    window.nexus.impact(profile).then(
      (v) => {
        if (live) {
          setItems(v)
        }
      },
      () => {
        if (live) {
          setItems(null)
        }
      }
    )
    return () => {
      live = false
    }
  }, [profile])
  return (
    <section className="mt-4 space-y-3" aria-label="确认删除账户">
      <h3 className="text-sm font-medium">确认删除「{name}」？</h3>
      <p className="text-muted-foreground">
        此操作会移除账户及其本地登录凭据。聊天记录会保留，已绑定此账户的会话无法继续发送消息。
      </p>
      {items === null ? (
        <p role="alert">无法核对关联会话，请重试。</p>
      ) : !items ? (
        <p>正在检查关联会话…</p>
      ) : (
        <details open={!!items.length}>
          <summary>关联会话 · {items.length}</summary>
          <ul className="mt-1 max-h-28 overflow-auto text-muted-foreground">
            {items.map((s, i) => (
              <li key={s.title + i} className="truncate">
                {s.title}
                {s.queued ? ` · 排队 ${s.queued}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex justify-end gap-2">
        <Button autoFocus size="sm" variant="ghost" disabled={deleting} onClick={cancel}>
          取消
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={deleting || !items}
          onClick={() => void confirm()}
        >
          {deleting ? '正在删除…' : '确认删除'}
        </Button>
      </div>
    </section>
  )
}

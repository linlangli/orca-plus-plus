import { Button } from '@/components/ui/button'

export function DeleteProfileConfirmation({
  name,
  deleting,
  cancel,
  confirm
}: {
  name: string
  deleting: boolean
  cancel: () => void
  confirm: () => Promise<void>
}) {
  return (
    <section className="mt-4 space-y-3" aria-label="确认删除账户">
      <h3 className="text-sm font-medium">确认删除「{name}」？</h3>
      <p className="text-muted-foreground">
        此操作会移除账户及其本地登录凭据。聊天记录会保留，已绑定此账户的会话无法继续发送消息。
      </p>
      <div className="flex justify-end gap-2">
        <Button autoFocus size="sm" variant="ghost" disabled={deleting} onClick={cancel}>
          取消
        </Button>
        <Button size="sm" variant="destructive" disabled={deleting} onClick={() => void confirm()}>
          {deleting ? '正在删除…' : '确认删除'}
        </Button>
      </div>
    </section>
  )
}

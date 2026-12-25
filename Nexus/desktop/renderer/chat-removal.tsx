import { useState, useEffect, useRef } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { codexBotId } from '../../protocol/bots'
import type { Session } from '../../protocol'
import { busy, explain } from './session-state'

export function useChatRemoval(hostId: string | undefined, refresh: () => void) {
  const [target, setTarget] = useState<Session>()
  function action(session: Session) {
    return {
      label: session.id === codexBotId ? '清空对话' : '删除',
      icon: <Trash2 />,
      destructive: true,
      run: () => setTarget(session)
    }
  }
  return {
    action,
    dialog: target && hostId && (
      <RemoveChat
        session={target}
        hostId={hostId}
        close={() => setTarget(undefined)}
        refresh={refresh}
      />
    )
  }
}
function RemoveChat({
  session,
  hostId,
  close,
  refresh
}: {
  session: Session
  hostId: string
  close: () => void
  refresh: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const bot = session.id === codexBotId
  const title = bot ? '清空对话' : '删除聊天'
  const blocked = busy(session) || session.queue.items.length > 0
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  async function remove() {
    setPending(true)
    try {
      await window.nexus.deleteChat(session.id, session.runId)
      localStorage.removeItem(`images.${hostId}.${session.id}`)
      localStorage.removeItem(`draft.${hostId}.${session.id}`)
      localStorage.removeItem(`scroll.${hostId}.${session.id}`)
      refresh()
      close()
    } catch (reason) {
      setError(explain(reason))
      setPending(false)
    }
  }
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="m-auto w-80 rounded-2xl bg-popover p-5 text-sm text-popover-foreground shadow-lg backdrop:bg-foreground/15"
      onCancel={(e) => {
        if (pending) {
          e.preventDefault()
        } else {
          close()
        }
      }}
    >
      <h2 className="font-medium">{title}？</h2>
      <p className="my-3 break-words text-xs leading-5 text-muted-foreground">
        {blocked ? (
          '请先结束当前任务并处理排队消息。'
        ) : (
          <>
            将删除「{session.title}」在 Nexus 中的聊天记录和本机草稿。
            {bot ? 'Bot 和名称会保留。' : ''}此操作无法撤销。
          </>
        )}
      </p>
      {error && (
        <p role="alert" className="mb-3 text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" disabled={pending} onClick={close}>
          取消
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={pending || blocked}
          onClick={() => void remove()}
        >
          {bot ? '清空' : '删除'}
        </Button>
      </div>
    </dialog>
  )
}

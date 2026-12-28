import { useState, useEffect, useRef } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { codexBotId } from '../../protocol/bots'
import type { Session } from '../../protocol'
import { busy, explain } from './session-state'

export function useChatRemoval(hostId: string | undefined, refresh: () => void) {
  const [target, setTarget] = useState<{ session: Session; destroy: boolean; projectId?: string }>()
  function action(session: Session, destroy = false, projectId?: string) {
    return {
      label: destroy
        ? '删除 Bot'
        : session.id === codexBotId || session.botAvatar !== undefined
          ? '清空对话'
          : '删除',
      icon: <Trash2 />,
      destructive: true,
      run: () => setTarget({ session, destroy, projectId })
    }
  }
  return {
    action,
    dialog: target && hostId && (
      <RemoveChat
        session={target.session}
        destroy={target.destroy}
        projectId={target.projectId}
        hostId={hostId}
        close={() => setTarget(undefined)}
        refresh={refresh}
      />
    )
  }
}
function RemoveChat({
  destroy,
  projectId,
  session,
  hostId,
  close,
  refresh
}: {
  session: Session
  destroy: boolean
  projectId?: string
  hostId: string
  close: () => void
  refresh: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const bot = !destroy && (session.id === codexBotId || session.botAvatar !== undefined)
  const title = destroy ? '删除 Bot' : bot ? '清空对话' : projectId ? '删除会话' : '删除聊天'
  const blocked = busy(session) || session.queue.items.length > 0
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  async function remove() {
    setPending(true)
    try {
      if (projectId) {
        await window.nexus.organize(projectId, {
          kind: 'deleteSession',
          id: session.id,
          runId: session.runId
        })
        const pinKey = `workspace.expanded.${hostId}.${session.workspaceId}.pin`
        if (localStorage.getItem(pinKey) === session.id) {
          localStorage.removeItem(pinKey)
        }
      } else {
        await (destroy
          ? window.nexus.bot({ kind: 'remove', id: session.id, runId: session.runId })
          : window.nexus.deleteChat(session.id, session.runId))
      }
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
        ) : projectId ? (
          <>
            将永久删除「{session.title}
            」的会话记录、草稿和文件撤销记录。工作区和磁盘文件会保留。此操作无法撤销。
          </>
        ) : (
          <>
            {destroy ? '将永久删除 Bot 配置及' : '将删除'}「{session.title}」在 Nexus
            中的聊天记录和本机草稿。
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

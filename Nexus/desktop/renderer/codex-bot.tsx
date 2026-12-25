import { Actions, renameAction, type Rename, type Action } from './workbench-controls'
import { codexBotId } from '../../protocol/bots'
import { MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Session } from '../../protocol'
import { busy } from './session-state'
import orbit from './orbit.png'
export function CodexBot({
  online,
  current,
  session,
  rename,
  clear,
  row,
  open
}: {
  online: boolean
  current: boolean
  session?: Session
  rename: Rename
  clear?: Action
  row: string
  open: () => void
}) {
  const name = session?.title ?? 'Codex'
  const waiting = session?.status === 'approval'
  return (
    <Actions
      actions={[
        { label: '打开对话', icon: <MessageSquare />, run: open },
        renameAction(rename, 'session', codexBotId, name),
        ...(clear ? [clear] : [])
      ]}
    >
      <Button
        variant="ghost"
        disabled={!online}
        onClick={open}
        title={`打开 ${name} 对话`}
        aria-pressed={current}
        data-current={current}
        className={`${row} w-full`}
      >
        <img src={orbit} alt="" className="size-5" />
        <span className="truncate">{name}</span>
        <span className="ml-auto inline-flex items-center gap-1 text-2xs text-muted-foreground">
          <span
            className={`size-1.5 rounded-full ${!online ? 'bg-muted-foreground' : waiting ? 'bg-status-warning-foreground' : 'bg-status-success'}`}
          />
          {!online ? '离线' : waiting ? '待审批' : session && busy(session) ? '运行中' : '空闲'}
        </span>
      </Button>
    </Actions>
  )
}

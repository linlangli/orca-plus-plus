import { IconButton, Actions, renameAction, type Rename, type Action } from './workbench-controls'
import { codexBotId } from '../../protocol/bots'
import { Pencil, Plus, MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Snapshot, Session } from '../../protocol'
import { busy } from './session-state'
import { BotPicture } from './bot-picture'
import { BotEditor } from './bot-editor'
import { useState } from 'react'

export function BotList({
  snapshot,
  online,
  local,
  session,
  rename,
  choose,
  row,
  heading,
  created,
  addChat,
  action
}: {
  snapshot?: Snapshot
  online: boolean
  local: boolean
  session?: Session
  rename: Rename
  choose: (id: string) => void
  row: string
  heading: string
  created: (id: string) => void
  addChat: (bot: 'codex') => void
  action: (s: Session, destroy?: boolean) => Action
}) {
  const [editor, edit] = useState<{ id?: string }>()
  const bots = [
    snapshot?.sessions.find((s) => s.id === codexBotId),
    ...(snapshot?.sessions.filter((s) => s.botAvatar !== undefined) ?? [])
  ]
  return (
    <>
      <div className={heading}>
        Bots
        {local && (
          <IconButton label="新建 Bot" onClick={() => edit({})}>
            <Plus />
          </IconButton>
        )}
      </div>
      {bots.map((bot) => (
        <BotRow
          key={bot?.id ?? codexBotId}
          {...{ online, rename, row }}
          session={bot}
          current={!!bot && session?.id === bot.id}
          clear={bot ? action(bot) : undefined}
          open={() => (bot ? choose(bot.id) : addChat('codex'))}
          extra={
            local && bot?.botAvatar !== undefined
              ? [
                  { label: '编辑 Bot', icon: <Pencil />, run: () => edit({ id: bot.id }) },
                  action(bot, true)
                ]
              : []
          }
        />
      ))}
      {editor && <BotEditor id={editor.id} close={() => edit(undefined)} created={created} />}
    </>
  )
}
function BotRow({
  extra,
  online,
  current,
  session,
  rename,
  clear,
  row,
  open
}: {
  extra: Action[]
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
        renameAction(rename, 'session', session?.id ?? codexBotId, name),
        ...extra,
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
        <BotPicture session={session} />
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

import { IconButton, Actions, renameAction, type Rename, type Action } from './workbench-controls'
import { codexBotId } from '../../protocol/bots'
import { Input } from '@/components/ui/input'
import { BotManager } from './bot-manager'
import { Settings2, Pencil, Plus, MessageSquare, ListFilter } from 'lucide-react'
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
  pinned,
  pinAction,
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
  pinned: string[]
  pinAction: (id: string) => Action
  action: (s: Session, destroy?: boolean) => Action
}) {
  const [editor, edit] = useState<{ id?: string }>()
  const [filtering, toggle] = useState(false)
  const [query, search] = useState('')
  const [status, select] = useState('all')
  const rank = (bot?: Session) =>
    pinned.includes(bot?.id ?? codexBotId) ? pinned.indexOf(bot?.id ?? codexBotId) : Infinity
  const [manager, manage] = useState(false)
  const key = `bot-order.${snapshot?.hostId}`
  const [sorted, sort] = useState<{ key: string; ids: string[] }>()
  const order = sorted?.key === key ? sorted.ids : (localStorage.getItem(key)?.split(',') ?? [])
  const position = (s?: Session) => {
    const index = order.indexOf(s?.id ?? '')
    return !s || s.id === codexBotId ? -1 : index === -1 ? Infinity : index
  }
  const custom = (snapshot?.sessions.filter((s) => s.botAvatar !== undefined) ?? []).sort(
    (a, b) => position(a) - position(b)
  )
  const bots = [snapshot?.sessions.find((s) => s.id === codexBotId), ...custom]
    .sort((a, b) => rank(a) - rank(b))
    .filter(
      (b) =>
        !filtering ||
        ((b?.title ?? 'Codex').toLowerCase().includes(query.toLowerCase().trim()) &&
          (status === 'all' ||
            (status === 'approval'
              ? b?.status === 'approval'
              : status === 'busy'
                ? b && busy(b)
                : !b || !busy(b))))
    )
  return (
    <>
      <div className={heading}>
        Bots
        <div className="flex items-center">
          {local && snapshot && (
            <IconButton label="管理 Bot" onClick={() => manage(true)}>
              <Settings2 />
            </IconButton>
          )}
          <IconButton label="筛选 Bot" onClick={() => toggle(!filtering)}>
            <ListFilter />
          </IconButton>
          {local && (
            <IconButton label="新建 Bot" onClick={() => edit({})}>
              <Plus />
            </IconButton>
          )}
        </div>
      </div>
      {filtering && (
        <div className="flex gap-1 py-1">
          <Input
            placeholder="搜索名称"
            aria-label="搜索 Bot"
            className="h-7 min-w-0 text-xs"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            className="bg-sidebar text-xs"
            aria-label="Bot 状态"
            value={status}
            onChange={(e) => select(e.target.value)}
          >
            <option value="all">全部</option>
            <option value="busy">执行中</option>
            <option value="approval">待审批</option>
            <option value="idle">空闲</option>
          </select>
        </div>
      )}
      {!bots.length && <p className="p-2 text-xs text-muted-foreground">没有匹配的 Bot</p>}
      {bots.map((bot) => (
        <BotRow
          key={bot?.id ?? codexBotId}
          {...{ online, rename, row }}
          session={bot}
          current={!!bot && session?.id === bot.id}
          clear={bot ? action(bot) : undefined}
          open={() => (bot ? choose(bot.id) : addChat('codex'))}
          extra={[
            pinAction(bot?.id ?? codexBotId),
            ...(local && bot?.botAvatar !== undefined
              ? [
                  { label: '编辑 Bot', icon: <Pencil />, run: () => edit({ id: bot.id }) },
                  action(bot, true)
                ]
              : [])
          ]}
        />
      ))}
      {manager && local && (
        <BotManager
          bots={custom}
          close={() => manage(false)}
          choose={choose}
          edit={(id) => {
            manage(false)
            edit({ id })
          }}
          reorder={(ids) => {
            localStorage.setItem(key, ids.join(','))
            sort({ key, ids })
          }}
        />
      )}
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
            className={`size-1.5 rounded-full ${session?.botDisabled || !online ? 'bg-muted-foreground' : waiting ? 'bg-status-warning-foreground' : 'bg-status-success'}`}
          />
          {session?.botDisabled
            ? '已停用'
            : !online
              ? '离线'
              : waiting
                ? '待审批'
                : session && busy(session)
                  ? '运行中'
                  : '空闲'}
        </span>
      </Button>
    </Actions>
  )
}

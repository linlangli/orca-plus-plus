import type { PeerEntry } from '../../protocol/peers'
import { useState, useImperativeHandle, type Ref } from 'react'
import {
  Check,
  ChevronsUpDown,
  Ellipsis,
  Plus,
  CircleAlert,
  CirclePause,
  Loader2,
  Monitor,
  ShieldCheck,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Snapshot } from '../../protocol'
import { useAttention, type HostEntry, type TaskLink } from './attention-feed'

import { useDeviceMenu } from './device-menu'
import { PeerDialog, type PeerView } from './peer-dialog'
import { Actions, More } from './workbench-controls'

export type Destination = Pick<TaskLink, 'sessionId' | 'hostId' | 'runId'>
export type SwitchHost = (name: string, target?: Destination) => void

type Props = {
  access: Ref<() => void>
  alias: string
  hosts: PeerEntry[]
  snapshot?: Snapshot
  failure: string
  reloadHosts: () => void
  switchTo: SwitchHost
}

const labels = {
  running: '执行中',
  stopping: '停止中',
  paused: '队列暂停',
  approval: '待审批',
  failed: '执行失败',
  interrupted: '已中断',
  idle: '已完成',
  stopped: '已停止'
}

const row =
  'h-auto min-w-0 flex-1 justify-start gap-2 px-2 py-2 text-left text-settings-detail font-normal'
const caption = 'px-2 py-1.5 text-2xs font-medium text-muted-foreground'

function HostRow({
  entry,
  current,
  menu,
  select
}: {
  entry: HostEntry
  current: boolean
  menu: ReturnType<typeof useDeviceMenu>
  select: () => void
}) {
  const { alias, tasks } = entry
  const actions = menu.actions(entry)
  const status = entry.paused
    ? '已断开'
    : tasks === undefined
      ? '连接中'
      : !tasks
        ? '离线'
        : alias
          ? tasks.latency === undefined
            ? '远程'
            : `${tasks.latency} ms`
          : '本机'
  return (
    <Actions actions={actions}>
      <div
        className={`flex items-center rounded-lg hover:bg-accent ${current ? 'bg-foreground/5' : ''}`}
      >
        <Button
          variant="ghost-inset"
          className={`${row} w-full`}
          onClick={select}
          aria-current={current}
        >
          <span className="relative">
            <Monitor />
            {tasks && (
              <span className="absolute -right-0.5 bottom-0 size-2 rounded-full border border-popover bg-status-success" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{menu.displayName(entry)}</span>
            {tasks?.items[0] && (
              <span className="block truncate text-2xs text-muted-foreground">
                {tasks.items[0].scope} · {tasks.items[0].title}
              </span>
            )}
          </span>
          <span className="text-2xs text-muted-foreground">{status}</span>
          {current && <Check className="size-3.5" />}
        </Button>
        {alias && <More label={`管理 ${alias}`} icon={<Ellipsis />} actions={actions} />}
      </div>
    </Actions>
  )
}

function TaskRow({
  item,
  select,
  dismiss
}: {
  item: TaskLink
  select: () => void
  dismiss: () => void
}) {
  const { status } = item
  const recover = status === 'failed' || status === 'interrupted'
  const pending = status === 'approval' || status === 'paused'
  const running = status === 'running' || status === 'stopping'
  const Icon = recover
    ? CircleAlert
    : status === 'approval'
      ? ShieldCheck
      : running
        ? Loader2
        : status === 'idle'
          ? Check
          : CirclePause
  return (
    <li className="flex items-center">
      <Button variant="ghost-inset" className={row} onClick={select}>
        <Icon
          className={
            running
              ? 'motion-safe:animate-spin'
              : pending
                ? 'text-status-warning-foreground'
                : 'text-muted-foreground'
          }
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{item.title}</span>
          <span className="block truncate text-2xs text-muted-foreground">
            {item.alias || '本机'} · {item.scope}
          </span>
        </span>
        <span
          className={
            pending ? 'text-2xs text-status-warning-foreground' : 'text-2xs text-muted-foreground'
          }
        >
          {labels[status]}
        </span>
      </Button>
      {recover && (
        <Button
          variant="ghost-inset"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label={`在此设备隐藏提醒 · ${item.title}`}
          title="在此设备隐藏提醒"
          onClick={dismiss}
        >
          <X />
        </Button>
      )}
    </li>
  )
}

export function HostPicker({
  access,
  alias,
  hosts,
  snapshot,
  failure,
  reloadHosts,
  switchTo
}: Props) {
  const [view, setView] = useState<PeerView>()
  function show(next: PeerView) {
    setOpen(false)
    setView(next)
  }
  const [open, setOpen] = useState(false)
  const { entries, pending, running, completed, dismiss } = useAttention(
    alias,
    hosts,
    snapshot,
    failure,
    open
  )
  useImperativeHandle(access, () => () => show({ kind: 'access', entry: entries[0] }))
  const menu = useDeviceMenu(show)
  const groups = entries
    .filter((entry) => entry.alias && entry.alias !== alias)
    .map((entry) => ({ label: entry.alias, actions: menu.actions(entry, true) }))
  const hostName = menu.displayName(entries[0])
  const online = !!snapshot && !failure
  function toggle(next: boolean) {
    if (next) {
      reloadHosts()
    }
    setOpen(next)
  }
  function visit({ alias: name, hostId, sessionId, runId }: TaskLink) {
    setOpen(false)
    switchTo(name, { hostId, sessionId, runId })
  }
  function rows(items: TaskLink[]) {
    return (
      <ul>
        {items.map((item) => (
          <TaskRow
            key={item.hostId + item.runId}
            item={item}
            select={() => visit(item)}
            dismiss={() => dismiss(item)}
          />
        ))}
      </ul>
    )
  }
  return (
    <>
      <Popover open={open} onOpenChange={toggle}>
        <Actions
          actions={menu.actions(entries[0])}
          groups={groups}
          onOpenChange={(visible) => {
            if (visible) {
              reloadHosts()
            }
          }}
        >
          <PopoverAnchor asChild>
            <div className="flex h-10 items-center gap-1 rounded-xl bg-foreground/5 hover:bg-sidebar-accent">
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  aria-label="切换主机"
                  className="min-w-0 flex-1 justify-start gap-2 rounded-lg px-2 hover:bg-transparent"
                >
                  <Monitor />
                  <span className="min-w-0 truncate" title={hostName}>
                    {hostName}
                  </span>
                  <span className="ml-auto flex shrink-0 items-center gap-1.5 text-2xs font-normal text-muted-foreground">
                    <span
                      className={`size-1.5 rounded-full ${online ? 'bg-status-success' : 'bg-muted-foreground'}`}
                    />
                    {online ? (alias ? '远程' : '本机') : failure ? '离线' : '连接中'}
                  </span>
                  <ChevronsUpDown className="size-3.5 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              {!!menu.access.pending.length && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    show({ kind: 'access', entry: entries.find((row) => !row.alias) ?? entries[0] })
                  }
                >
                  <ShieldCheck />
                  配对请求
                </Button>
              )}
              {!!pending.length && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`${pending.length} 项待处理`}
                  className="mr-1 h-6 min-w-6 rounded-md bg-status-warning-background px-1 text-xs font-semibold text-status-warning-foreground tabular-nums hover:bg-status-warning-background hover:text-status-warning-foreground"
                  onClick={() => (pending.length === 1 ? visit(pending[0]) : toggle(true))}
                >
                  {pending.length}
                </Button>
              )}
            </div>
          </PopoverAnchor>
        </Actions>
        <PopoverContent
          tone="menu"
          align="start"
          sideOffset={6}
          aria-label="主机与任务"
          className="z-50 max-h-[min(80vh,var(--radix-popover-content-available-height))] w-80 overflow-y-auto"
        >
          <p className={`${caption} flex items-center justify-between`}>
            我的电脑<span>{entries.filter((e) => e.tasks).length} 台在线</span>
          </p>
          {entries.map((entry) => (
            <HostRow
              key={entry.alias}
              entry={entry}
              menu={menu}
              current={alias === entry.alias}
              select={() => {
                setOpen(false)
                if (entry.paused) {
                  show({ kind: 'reconnect', entry })
                } else {
                  switchTo(entry.alias)
                }
              }}
            />
          ))}
          <Button
            variant="ghost-inset"
            className={`${row} w-full text-muted-foreground`}
            onClick={() => show({ kind: 'pair', entry: entries[0] })}
          >
            <Plus />
            添加设备
          </Button>
          {!!pending.length && (
            <section className="mt-1 border-t border-border pt-1">
              <h3 className={caption}>待处理 · {pending.length}</h3>
              {rows(pending)}
            </section>
          )}
          {!!running.length && (
            <section className="mt-1 border-t border-border pt-1">
              <h3 className={caption}>执行中 · {running.length}</h3>
              {rows(running)}
            </section>
          )}
          {!!completed.length && (
            <details className="mt-1 border-t border-border pt-1">
              <summary className={caption}>最近结束</summary>
              {rows(completed)}
            </details>
          )}
        </PopoverContent>
      </Popover>
      {view && (
        <PeerDialog
          view={view}
          menu={menu}
          current={alias}
          close={() => setView(undefined)}
          changed={(destination) => {
            setView(undefined)
            reloadHosts()
            if (destination !== undefined) {
              switchTo(destination)
            } else {
              setOpen(true)
            }
          }}
        />
      )}
    </>
  )
}

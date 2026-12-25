import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link2, Monitor, Pencil, RotateCw, ShieldCheck, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MobileAccess } from './mobile-access'
import { Input } from '@/components/ui/input'
import type { Pairing } from '../../protocol/peers'
import type { HostEntry } from './attention-feed'
import { explain } from './session-state'
import type { Action } from './workbench-controls'

const titles = {
  pair: '添加远程设备',
  rename: '编辑设备名称',
  delete: '移除设备',
  info: '设备详情',
  reconnect: '重新连接',
  disconnect: '断开连接'
}
const submitLabels = { ...titles, pair: '下一步', rename: '保存', delete: '确认移除' }
type Operation = keyof typeof titles
export type PeerView = { kind: Operation; entry: HostEntry }

export function peerActions(entry: HostEntry, show: (view: PeerView) => void): Action[] {
  const run = (kind: Operation) => () => show({ kind, entry })
  const info = { label: titles.info, icon: <Monitor />, run: run('info') }
  if (!entry.alias) {
    return [info]
  }
  return [
    { label: '编辑名称', icon: <Pencil />, run: run('rename') },
    info,
    entry.tasks
      ? { label: titles.disconnect, icon: <Link2 />, run: run('disconnect') }
      : { label: titles.reconnect, icon: <RotateCw />, run: run('reconnect') },
    { label: titles.delete, icon: <Trash2 />, destructive: true, run: run('delete') }
  ]
}

export function PeerDialog({
  view,
  current,
  close,
  changed
}: {
  view: PeerView
  current: string
  close: () => void
  changed: (destination?: string) => void
}) {
  const {
    kind,
    entry: { alias, tasks, paused }
  } = view
  const ref = useRef<HTMLDialogElement>(null)
  const [pair, setPair] = useState<Pairing>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const named = kind === 'rename' || kind === 'pair'
  const active = current === alias
  const title = pair ? '核对配对信息' : titles[kind]
  const Icon = pair
    ? ShieldCheck
    : kind === 'delete'
      ? Trash2
      : kind === 'rename'
        ? Pencil
        : Monitor
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    dialog?.querySelector('input')?.select()
    return () => dialog?.close()
  }, [])
  const connected = useEffectEvent(() => changed())
  useEffect(() => {
    if (!pair) {
      return
    }
    let live = true
    let timer: number
    const check = async () => {
      try {
        const waiting = await window.nexus.managePeer({ kind: 'check', id: pair.deviceId })
        if (live && waiting) {
          timer = window.setTimeout(check, 2500)
        } else if (live) {
          connected()
        }
      } catch (reason) {
        if (live) {
          setError(explain(reason))
        }
      }
    }
    timer = window.setTimeout(check, 1500)
    return () => {
      live = false
      clearTimeout(timer)
      void window.nexus.managePeer({ kind: 'cancel', id: pair.deviceId }).catch(() => {})
    }
  }, [pair])
  function cancel() {
    if (busy) {
      return
    }
    close()
  }
  async function submit(form: HTMLFormElement) {
    if (busy || pair || kind === 'info') {
      return
    }
    const fields = new FormData(form)
    const next = String(fields.get('name') ?? '').trim()
    setBusy(true)
    setError('')
    try {
      if (kind === 'pair') {
        const identity = await window.nexus.managePeer({
          kind,
          name: next,
          offer: String(fields.get('offer'))
        })
        if (identity) {
          setPair(identity)
        }
      } else {
        await window.nexus.managePeer(
          kind === 'rename' ? { kind, name: alias, next } : { kind, name: alias }
        )
        changed(kind === 'reconnect' ? alias : active ? (kind === 'rename' ? next : '') : undefined)
      }
    } catch (reason) {
      setError(explain(reason))
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="peer-title"
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
      className="fixed inset-0 m-auto max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-popover p-5 text-xs leading-5 text-popover-foreground shadow-floating backdrop:bg-black/50 backdrop:backdrop-blur-[3px]"
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void submit(e.currentTarget)
        }}
      >
        <header className="flex items-center gap-2">
          <Icon className="size-4" />
          <h2 id="peer-title" className="flex-1 text-sm font-semibold">
            {title}
          </h2>
          <Button
            size="icon-sm"
            variant="ghost-muted"
            type="button"
            aria-label="关闭"
            disabled={busy}
            onClick={cancel}
          >
            <X />
          </Button>
        </header>
        {pair ? (
          <div className="space-y-3">
            <p>
              请在远端运行 <code className="select-text">node Nexus/out/cli.mjs devices</code>
              ，核对设备 ID 和校验码后批准配对。
            </p>
            <div className="select-text rounded-xl bg-muted p-3 text-center">
              <p className="break-all font-mono">{pair.deviceId}</p>
              <p className="mt-2 font-mono text-lg font-semibold tracking-wider">{pair.code}</p>
            </div>
            <code className="block select-text break-all text-muted-foreground">
              node Nexus/out/cli.mjs approve {pair.deviceId}
            </code>
            <p>配对后可访问远端项目、发送消息和处理审批。邀请自生成起两分钟内有效。</p>
            {!error && (
              <p role="status" className="text-muted-foreground">
                正在等待远端批准…
              </p>
            )}
          </div>
        ) : named ? (
          <>
            <label className="block space-y-1.5">
              <span className="text-muted-foreground">设备名称</span>
              <Input
                name="name"
                defaultValue={kind === 'rename' ? alias : ''}
                required
                maxLength={48}
                placeholder="例如：工作室主机"
                autoComplete="off"
              />
            </label>
            {kind === 'pair' ? (
              <label className="block space-y-1.5">
                <span className="text-muted-foreground">一次性邀请</span>
                <Input
                  type="password"
                  name="offer"
                  required
                  maxLength={1024}
                  autoComplete="off"
                  placeholder="粘贴远端 Nexus 生成的邀请"
                />
                <span className="block select-text text-muted-foreground">
                  在已开启远程连接的主机运行 <code>node Nexus/out/cli.mjs offer</code> 获取邀请。
                </span>
              </label>
            ) : (
              <p className="text-muted-foreground">仅更改本机保存的设备别名。</p>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center gap-3 rounded-xl bg-muted p-3">
              <Monitor className="size-5 shrink-0" />
              <div className="min-w-0">
                <p className="truncate font-medium">{alias || tasks?.hostName || '本机'}</p>
                <p className="text-muted-foreground">
                  {active && '当前设备 · '}
                  {paused
                    ? '已断开'
                    : tasks
                      ? alias
                        ? '远程在线'
                        : '本机'
                      : tasks === null
                        ? '离线'
                        : '连接中'}
                </p>
              </div>
            </div>
            {kind === 'info' && <MobileAccess alias={alias} />}
            {kind === 'info' && tasks && (
              <dl className="grid select-text grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
                <dt className="text-muted-foreground">主机名称</dt>
                <dd className="break-all">{tasks.hostName}</dd>
                <dt className="text-muted-foreground">主机 ID</dt>
                <dd className="break-all">{tasks.hostId}</dd>
              </dl>
            )}
            {kind === 'delete' && (
              <p>
                将移除本机保存的连接凭据，再次连接需要重新配对。远端文件和任务会保留。
                {active && '移除后将切回本机。'}
              </p>
            )}
            {kind === 'disconnect' && (
              <p>
                暂停本次使用期间的自动连接，远端任务会继续运行。{active && '断开后将切回本机。'}
              </p>
            )}
            {kind === 'reconnect' && <p>连接成功后将切换到这台设备。</p>}
          </>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {kind !== 'info' && (
          <footer className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={cancel}>
              取消
            </Button>
            {pair ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setPair(undefined)
                  setError('')
                }}
              >
                重新配对
              </Button>
            ) : (
              <Button
                type="submit"
                size="sm"
                variant={kind === 'delete' ? 'destructive' : 'default'}
                disabled={busy}
              >
                {busy ? '处理中…' : submitLabels[kind]}
              </Button>
            )}
          </footer>
        )}
      </form>
    </dialog>
  )
}

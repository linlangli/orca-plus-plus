import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { AccessState, NetworkControl } from '../../protocol/tailnet'
import { explain } from './session-state'

export function pairingCode(code?: string) {
  return code?.match(/.{1,4}/g)?.join(' ')
}

export function useAccess() {
  const [state, setState] = useState<AccessState>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = state?.enabled || state?.managed
  useEffect(() => {
    if (busy) {
      return
    }
    let live = true
    let timer: number
    async function poll() {
      try {
        const next = await window.nexus.network({ kind: 'status' })
        if (live) {
          setState(next)
        }
      } catch (reason) {
        if (live) {
          setError(explain(reason))
        }
      } finally {
        if (live) {
          timer = window.setTimeout(poll, active ? 2000 : 15000)
        }
      }
    }
    void poll()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [active, busy])
  async function run(action: NetworkControl) {
    setBusy(true)
    try {
      const result = await window.nexus.network(action)
      setState(result)
      setError('')
      return result
    } catch (reason) {
      setError(explain(reason))
      return null
    } finally {
      setBusy(false)
    }
  }
  const pending = state?.devices.filter((row) => row.status === 'pending') ?? []
  return { state, busy, error, pending, run }
}

export function TrustedDevices({ access }: { access: ReturnType<typeof useAccess> }) {
  const { state, busy, run, error } = access
  const [confirm, setConfirm] = useState('')
  const devices = state?.devices ?? []
  return (
    <>
      <section className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">
            {state?.managed
              ? '命令行管理'
              : state?.enabled
                ? state.address
                  ? '已允许远程访问'
                  : '正在等待网络'
                : '远程访问已关闭'}
          </h3>
          <p className="select-text text-muted-foreground">
            {state?.outdated
              ? '需重启旧版后台服务，有任务运行时不会重启。'
              : state?.address || '关闭访问会保留已配对的设备。'}
          </p>
        </div>
        {!state?.managed && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="bg-foreground/10"
            disabled={busy}
            onClick={() =>
              void run(
                state?.outdated ? { kind: 'upgrade' } : { kind: 'toggle', enabled: !state?.enabled }
              )
            }
          >
            {state?.outdated ? '更新后台并开启' : state?.enabled ? '暂停访问' : '允许远程访问'}
          </Button>
        )}
      </section>
      {(error || state?.error) && (
        <p role="alert" className="text-destructive">
          {error || state?.error}
        </p>
      )}
      {!!access.pending.length && (
        <p>请核对两端校验码。授权后，该电脑可访问项目、发送消息并处理审批。</p>
      )}
      {!devices.length && (
        <p className="rounded-xl bg-foreground/5 p-4 text-center text-muted-foreground">
          暂无授权设备。请在另一台电脑选择「添加远程设备」。
        </p>
      )}
      {[...devices]
        .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'))
        .map((device) => {
          const pending = device.status === 'pending'
          const deviceId = device.deviceId
          const revoke = () => void run({ kind: 'revoke', deviceId })
          return (
            <div
              key={deviceId}
              className="flex flex-wrap items-center gap-2 rounded-xl bg-foreground/5 p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{device.name}</p>
                <p className="text-muted-foreground">
                  {pending
                    ? '请求配对 · 两分钟内有效'
                    : confirm === deviceId
                      ? '撤销后需要重新配对'
                      : '已授权'}
                </p>
                <p className="mt-1 select-text font-mono text-sm font-medium tracking-wide">
                  {pairingCode(device.code)}
                </p>
              </div>
              {pending ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    className="bg-foreground/10"
                    size="sm"
                    disabled={busy}
                    onClick={revoke}
                  >
                    拒绝
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void run({ kind: 'approve', deviceId })}
                  >
                    允许配对
                  </Button>
                </>
              ) : confirm === deviceId ? (
                <>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm('')}>
                    取消
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={revoke}
                  >
                    确认撤销
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="bg-foreground/10"
                  disabled={busy}
                  onClick={() => setConfirm(deviceId)}
                >
                  撤销授权
                </Button>
              )}
            </div>
          )
        })}
    </>
  )
}

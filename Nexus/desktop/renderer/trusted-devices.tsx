import { useEffect, useState } from 'react'
import { Monitor, ShieldCheck } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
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
  const [pollError, setPollError] = useState('')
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
          setPollError('')
        }
      } catch (reason) {
        if (live) {
          setPollError(explain(reason))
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
  return { state, busy, error: error || pollError, pending, run }
}

type AccessProps = { access: ReturnType<typeof useAccess> }

function connectionLabel(state?: AccessState) {
  if (!state) {
    return '正在读取访问状态…'
  }
  if (state.managed) {
    return `由命令行管理 · ${state.address ?? '本机'}`
  }
  if (state.outdated) {
    return '需更新后台服务，有任务运行时不会重启。'
  }
  if (!state.enabled) {
    return '通过 Tailscale 接受其他电脑的配对请求。'
  }
  return state.address ? `Tailscale · ${state.address}` : '等待 Tailscale 连接，恢复后自动开启。'
}

export function ComputerAccess({ access }: AccessProps) {
  const { state, busy, error, run } = access
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-3">
        <Monitor className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium">允许远程访问</h3>
          <p className="select-text text-muted-foreground">{connectionLabel(state)}</p>
        </div>
        {state?.outdated && (
          <Button
            type="button"
            variant="secondary"
            className="bg-foreground/10"
            size="sm"
            disabled={busy}
            onClick={() => void run({ kind: 'upgrade' })}
          >
            {state.enabled ? '更新后台' : '更新后台并开启'}
          </Button>
        )}
        {!state?.managed && (!state?.outdated || state.enabled) && (
          <Switch
            aria-label="允许远程访问"
            checked={!!state?.enabled}
            disabled={busy || !state}
            onCheckedChange={(enabled) => void run({ kind: 'toggle', enabled })}
          />
        )}
      </div>
      {(error || state?.error) && (
        <div className="flex items-center gap-2">
          <p role="alert" className="flex-1 text-destructive">
            {error || state?.error}
          </p>
          {state?.enabled && state.error && (
            <Button
              type="button"
              variant="secondary"
              className="bg-foreground/10"
              size="sm"
              disabled={busy}
              onClick={() => void run({ kind: 'toggle', enabled: true })}
            >
              重试
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

export function TrustedDevices({ access }: AccessProps) {
  const { state, busy, run } = access
  const [confirm, setConfirm] = useState('')
  const devices = state?.devices ?? []
  if (!state) {
    return null
  }
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-3 text-sm font-medium">
        <ShieldCheck className="size-4 text-muted-foreground" />
        {access.pending.length ? '配对请求与已授权设备' : '已授权设备'}
      </h3>
      {!!access.pending.length && (
        <p>请核对两端校验码。授权后，该电脑可访问项目、发送消息并处理审批。</p>
      )}
      {!devices.length && (
        <p className="rounded-xl bg-foreground/5 p-4 text-center text-muted-foreground">
          {state.enabled || state.managed
            ? '请在另一台电脑选择「添加远程设备」发起配对。'
            : '暂无授权设备'}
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
    </section>
  )
}

import { useEffect, useState } from 'react'
import { Monitor, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Computer } from '../../protocol/tailnet'
import { explain } from './session-state'

export function ComputerPicker({ busy, legacy }: { busy: boolean; legacy: () => void }) {
  const [list, setList] = useState<Computer[]>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [manual, setManual] = useState(false)
  useEffect(() => {
    let live = true
    void window.nexus.discover().then(
      (result) => {
        if (live) {
          setList(result)
        }
      },
      (reason) => {
        if (live) {
          setError(explain(reason))
        }
      }
    )
    return () => {
      live = false
    }
  }, [refresh])
  const loading = !list && !error
  return (
    <>
      <p className="text-muted-foreground">
        两台电脑登录同一 Tailscale 网络。在对方 Nexus
        中右键本机，选择「远程访问」并开启「允许远程访问」。
      </p>
      {!manual && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-medium">{list ? 'Tailscale 已连接' : '可连接的电脑'}</h3>
            <Button
              type="button"
              variant="ghost-muted"
              size="sm"
              disabled={busy || loading}
              onClick={() => {
                setList(undefined)
                setError('')
                setRefresh(refresh + 1)
              }}
            >
              <RotateCw className={loading ? 'motion-safe:animate-spin' : ''} />
              刷新
            </Button>
          </div>
          {list?.length ? (
            list.map((peer) => (
              <div
                key={peer.address}
                className="flex items-center gap-3 rounded-xl bg-foreground/5 p-3"
              >
                <Monitor className="size-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{peer.name}</p>
                  <p className="text-muted-foreground">
                    {peer.os} · {peer.address}
                  </p>
                </div>
                <Button size="sm" type="submit" name="target" value={peer.address} disabled={busy}>
                  连接
                </Button>
              </div>
            ))
          ) : (
            <p
              role="status"
              className="rounded-xl bg-foreground/5 p-4 text-center text-muted-foreground"
            >
              {error ||
                (loading ? '正在查找电脑…' : '暂未找到可添加的电脑，请确认对方在线并刷新。')}
            </p>
          )}
        </section>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="secondary"
          className="bg-foreground/10"
          size="sm"
          disabled={busy}
          onClick={() => setManual(!manual)}
        >
          {manual ? '收起地址' : '手动输入地址'}
        </Button>
        <Button type="button" variant="ghost-muted" size="sm" disabled={busy} onClick={legacy}>
          使用一次性邀请
        </Button>
      </div>
      {manual && (
        <div className="flex items-center gap-2">
          <Input
            name="address"
            placeholder="Tailscale IPv4 或 MagicDNS 名称"
            maxLength={254}
            aria-label="设备地址"
          />
          <Button size="sm" type="submit" disabled={busy}>
            连接
          </Button>
        </div>
      )}
    </>
  )
}

export function ConnectionInfo({ alias }: { alias: string }) {
  const [peer, setPeer] = useState<Computer | null>()
  useEffect(() => {
    let live = true
    void window.nexus
      .computer(alias)
      .then((value) => {
        if (live) {
          setPeer(value)
        }
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [alias])
  if (!peer) {
    return null
  }
  return (
    <dl className="grid select-text grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
      {peer.os && (
        <>
          <dt className="text-muted-foreground">操作系统</dt>
          <dd>{peer.os}</dd>
        </>
      )}
      <dt className="text-muted-foreground">Tailscale 地址</dt>
      <dd>{peer.address}</dd>
      {peer.dns && (
        <>
          <dt className="text-muted-foreground">MagicDNS</dt>
          <dd className="break-all">{peer.dns}</dd>
        </>
      )}
      {alias && (
        <>
          <dt className="text-muted-foreground">连接路径</dt>
          <dd>{peer.path}</dd>
        </>
      )}
    </dl>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Copy, Check, QrCode } from 'lucide-react'
import { pairingMinutes } from '../../protocol/tailnet'
import { AccessRefresh } from './access-refresh'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import type { useAccess } from './trusted-devices'

const expiry = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'long',
  timeStyle: 'medium',
  hourCycle: 'h23'
})

function PhoneCode({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const target = canvas.current
    if (target) {
      void import('qrcode')
        .then(({ toCanvas }) => toCanvas(target, url, { width: 200, margin: 4 }))
        .catch(() => setFailed(true))
    }
  }, [url])
  return failed ? (
    <p role="alert">二维码生成失败，请刷新。</p>
  ) : (
    <canvas ref={canvas} className="mx-auto rounded-lg" aria-label="手机配对二维码" />
  )
}

export function PairingLink({ access }: { access: ReturnType<typeof useAccess> }) {
  const { state, busy, run } = access
  const [qr, setQr] = useState(false)
  const [copied, setCopied] = useState('')
  const [failure, setFailure] = useState('')
  const needsSetup = !!state?.serveSetup
  useEffect(() => {
    if (needsSetup) {
      void window.nexus.setupServe().catch(() => setFailure('无法打开 Tailscale 授权页。'))
    }
  }, [needsSetup])
  const invitation = state?.invitation
  if (!invitation || state.outdated) {
    return null
  }
  const { url, expires, minutes = pairingMinutes[0] } = invitation
  async function copy() {
    try {
      setCopied(await window.nexus.copyPairingLink())
      setFailure('')
    } catch {
      setFailure('无法复制当前配对链接，请刷新后重试。')
    }
  }
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-sm font-medium whitespace-nowrap">配对链接</h3>
        <label className="flex items-center gap-1 text-muted-foreground">
          有效期
          <select
            className="rounded-md bg-muted px-2 py-1 text-xs text-foreground"
            disabled={busy}
            value={minutes}
            onChange={(event) => {
              const next = pairingMinutes.find((value) => value === Number(event.target.value))
              if (next && next !== minutes) {
                setCopied('')
                void run({ kind: 'refreshLink', minutes: next })
              }
            }}
          >
            {pairingMinutes.map((value) => (
              <option key={value} value={value}>
                {value < 60 ? `${value} 分钟` : `${value / 60} 小时`}
              </option>
            ))}
          </select>
        </label>
        <AccessRefresh
          label="更换配对链接"
          busy={busy}
          onRefresh={() => void run({ kind: 'refreshLink' })}
        />
      </div>
      <p className="text-muted-foreground tabular-nums">单次有效 · {expiry.format(expires)} 到期</p>
      <div className="flex items-center gap-1">
        <Input
          disabled={busy}
          readOnly
          value={url}
          aria-label="配对链接"
          onFocus={(event) => event.target.select()}
          className="min-w-0 flex-1"
        />
        <Button
          size="sm"
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => void copy()}
        >
          {copied === url ? (
            <>
              <Check />
              已复制
            </>
          ) : (
            <>
              <Copy />
              复制
            </>
          )}
        </Button>
        {!state.phoneError && (
          <Button
            size="icon-sm"
            type="button"
            variant="ghost"
            aria-label="配对二维码"
            title="配对二维码"
            aria-pressed={qr}
            onClick={() => setQr(!qr)}
          >
            <QrCode />
          </Button>
        )}
      </div>
      <p className="text-muted-foreground">
        更改有效期会替换旧链接。在另一台设备选择「添加设备」并粘贴链接。
      </p>
      {failure && <p role="alert">{failure}</p>}
      {state.phoneError && !needsSetup && (
        <p role="alert" className="text-muted-foreground">
          {state.phoneError}
        </p>
      )}
      {!state.phoneError && qr && <PhoneCode key={url} url={url} />}
    </section>
  )
}

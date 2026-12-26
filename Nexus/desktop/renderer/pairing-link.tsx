import { useEffect, useRef, useState } from 'react'
import { Copy, Check, QrCode } from 'lucide-react'
import { AccessRefresh } from './access-refresh'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import type { useAccess } from './trusted-devices'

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
  const invitation = state?.invitation
  if (!invitation || state.outdated) {
    return null
  }
  const { url, expires } = invitation
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(url)
      setFailure('')
    } catch {
      setFailure('复制失败，请选中链接手动复制。')
    }
  }
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-sm font-medium">配对链接</h3>
        <span className="text-muted-foreground">
          单次有效 · {new Date(expires).toLocaleTimeString()} 到期
        </span>
        <AccessRefresh
          label="更换配对链接"
          busy={busy}
          onRefresh={() => void run({ kind: 'refreshLink' })}
        />
      </div>
      <div className="flex items-center gap-1">
        <Input
          readOnly
          value={url}
          aria-label="配对链接"
          onFocus={(event) => event.target.select()}
          className="min-w-0 flex-1"
        />
        <Button size="sm" type="button" variant="secondary" onClick={() => void copy()}>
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
      <p className="text-muted-foreground">在另一台设备的 Nexus 中选择「添加设备」，粘贴链接。</p>
      {failure && <p role="alert">{failure}</p>}
      {state.phoneError ? (
        <div className="flex items-center gap-2">
          <p className="flex-1 text-muted-foreground">{state.phoneError} 电脑可直接配对。</p>
          {state.serveSetup && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                void window.nexus.setupServe().catch(() => setFailure('无法打开 Tailscale 设置。'))
              }
            >
              启用 Serve
            </Button>
          )}
        </div>
      ) : (
        qr && <PhoneCode key={url} url={url} />
      )}
    </section>
  )
}

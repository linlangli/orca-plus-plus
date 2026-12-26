import { useEffect, useRef, useState } from 'react'
import { Smartphone } from 'lucide-react'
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

export function MobileAccess({ access }: { access: ReturnType<typeof useAccess> }) {
  const { state, busy, run } = access
  const [id, setId] = useState('')
  useEffect(
    () => () => {
      if (id) {
        void window.nexus.network({ kind: 'cancelPhone', id }).catch(() => {})
      }
    },
    [id]
  )
  if (!state?.enabled || state.managed || state.outdated) {
    return null
  }
  const invitation = state.invitation?.id === id ? state.invitation : undefined
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-3">
        <Smartphone className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium">连接手机</h3>
          <p className="text-muted-foreground">手机连接同一 Tailscale 网络后，用相机扫码。</p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || !state.address}
          onClick={() => {
            const next = crypto.randomUUID()
            setId(next)
            void run({ kind: 'invitePhone', id: next })
          }}
        >
          {invitation ? '刷新二维码' : '显示二维码'}
        </Button>
      </div>
      {state.phoneError && (
        <p role="alert" className="text-destructive">
          {state.phoneError}
        </p>
      )}
      {invitation && (
        <>
          <PhoneCode key={id} url={invitation.url} />
          <p className="text-center text-muted-foreground">
            单次有效 · {new Date(invitation.expires).toLocaleTimeString()} 到期
          </p>
        </>
      )}
    </section>
  )
}

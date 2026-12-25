import { useState } from 'react'
import { Copy, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import type { useDeviceMenu } from './device-menu'
import { explain } from './session-state'

type Mobile = NonNullable<ReturnType<typeof useDeviceMenu>['mobile']>

function PhoneLink({ entry }: { entry: Mobile }) {
  const [copyError, fail] = useState('')
  const port = new URL(entry.url).port
  return (
    <div className="space-y-2 rounded-xl bg-foreground/5 p-3">
      <p>可查看全部会话、发送和停止任务、审批命令。文件审批留在电脑。</p>
      {!entry.connected && (
        <>
          <p className="select-text text-muted-foreground">
            手机通过 SSH 连接此电脑，设置本地端口转发 {port} → 127.0.0.1:{port}
            ，再用手机浏览器打开一次性链接。请勿分享。
          </p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 select-text break-all">{entry.url}</code>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="复制链接"
              title="复制链接"
              onClick={() =>
                void navigator.clipboard.writeText(entry.url).then(
                  () => fail(''),
                  (e) => fail(explain(e))
                )
              }
            >
              <Copy />
            </Button>
          </div>
          {copyError && (
            <p role="alert" className="text-destructive">
              {copyError}
            </p>
          )}
        </>
      )}
    </div>
  )
}

export function MobileAccess({
  alias,
  menu
}: {
  alias: string
  menu: ReturnType<typeof useDeviceMenu>
}) {
  const { mobile, mobileBusy, mobileError, toggleMobile } = menu
  const entry = mobile?.name === alias ? mobile : null
  const elsewhere = mobile && !entry
  const target = alias ? `「${alias}」` : '本机'
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-3">
        <Smartphone className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium">手机控制</h3>
          <p className="break-words text-muted-foreground">
            {elsewhere
              ? `「${mobile.name || '本机'}」正在使用手机控制，请先关闭。`
              : entry
                ? `${target} · ${entry.connected ? '已连接' : '等待手机连接'} · ${new Date(entry.expires).toLocaleTimeString()} 到期`
                : `通过 SSH 临时控制${target}，有效期 30 分钟。`}
          </p>
        </div>
        <Switch
          aria-label="手机控制"
          checked={!!entry}
          disabled={mobileBusy || !!elsewhere}
          onCheckedChange={() => void toggleMobile(alias)}
        />
      </div>
      {mobileError && (
        <p role="alert" className="text-destructive">
          {mobileError}
        </p>
      )}
      {entry && <PhoneLink entry={entry} />}
    </section>
  )
}

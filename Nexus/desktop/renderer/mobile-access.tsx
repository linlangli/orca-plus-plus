import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { explain } from './session-state'
export function MobileAccess({
  entry,
  error
}: {
  entry: Awaited<ReturnType<typeof window.nexus.mobile>>
  error: string
}) {
  const [copyError, fail] = useState('')
  if (!entry) {
    return <p role="status">{error || '手机控制已关闭'}</p>
  }
  const port = new URL(entry.url).port
  return (
    <div className="space-y-2 text-xs">
      <p className="text-muted-foreground">
        授权 30
        分钟，可查看该主机全部会话、发送任务、停止和审批命令。沿用会话权限，文件审批留在电脑。
      </p>
      <div className="select-text space-y-1">
        <p>
          {entry.name || '本机'} · {entry.connected ? '已连接' : '等待手机'} ·{' '}
          {new Date(entry.expires).toLocaleTimeString()} 到期
        </p>
        {!entry.connected && (
          <>
            <p>
              手机通过 SSH 连接此电脑，本地端口转发 {port} → 127.0.0.1:{port}
              ，然后在手机浏览器打开一次性链接。请勿分享。
            </p>
            <code className="block break-all">{entry.url}</code>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() =>
                void navigator.clipboard.writeText(entry.url).catch((e) => fail(explain(e)))
              }
            >
              复制链接
            </Button>
          </>
        )}
      </div>
      {(error || copyError) && <p role="alert">{error || copyError}</p>}
    </div>
  )
}

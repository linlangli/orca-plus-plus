import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { explain } from './session-state'
import type { AccountOverview } from '../../protocol/profiles'

export function AccountNetwork({ onSave }: { onSave: () => Promise<unknown> }) {
  const [saved, setSaved] = useState('')
  const [url, setUrl] = useState('')
  const [feedback, setFeedback] = useState('')
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState('read')
  const [timing, setTiming] = useState<AccountOverview['timing']>()
  useEffect(() => {
    let live = true
    void window.nexus
      .proxy({ kind: 'read' })
      .then(
        (value) => {
          if (live) {
            setUrl(value)
            setSaved(value)
          }
        },
        (error) => {
          if (live) {
            setFailed(true)
            setFeedback(explain(error))
          }
        }
      )
      .finally(() => {
        if (live) {
          setBusy('')
        }
      })
    return () => {
      live = false
    }
  }, [])
  async function run(kind: 'test' | 'save') {
    setBusy(kind)
    setFailed(false)
    setFeedback('')
    try {
      const result = await window.nexus.proxy({ kind, url })
      if (kind === 'save') {
        setSaved(result)
        setUrl(result)
        setFeedback('已保存，新请求将使用此设置。')
        await onSave()
      } else {
        setFeedback(result)
      }
    } catch (error) {
      setFailed(true)
      setFeedback(explain(error))
    } finally {
      setBusy('')
    }
  }
  return (
    <details
      className="my-3 border-t border-border pt-3"
      onToggle={(e) => {
        if (e.currentTarget.open) {
          void window.nexus.accountOverview().then(
            (value) => setTiming(value.timing),
            () => setTiming(undefined)
          )
        }
      }}
    >
      <summary className="cursor-pointer break-all text-muted-foreground">
        代理与诊断 · {saved || '跟随环境'}
      </summary>
      <div className="mt-2 space-y-2">
        <Input
          aria-label="代理地址"
          disabled={!!busy}
          placeholder="127.0.0.1:7890"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value)
            setFeedback('')
          }}
        />
        <div className="flex items-center gap-2">
          <span className="mr-auto text-muted-foreground">留空跟随环境</span>
          <Button
            size="sm"
            variant="outline"
            disabled={!!busy || !url.trim()}
            onClick={() => void run('test')}
          >
            {busy === 'test' ? '测试中…' : '测试连接'}
          </Button>
          <Button
            size="sm"
            disabled={!!busy || (url === saved && !failed)}
            onClick={() => void run('save')}
          >
            保存
          </Button>
        </div>
        {feedback && (
          <p role="status" className={failed ? 'text-destructive' : 'text-muted-foreground'}>
            {feedback}
          </p>
        )}
        {!timing && (
          <p className="text-muted-foreground">完成一次 Codex 对话后，可在此查看响应耗时。</p>
        )}
        {timing && (
          <p className="text-muted-foreground">
            最近一次 Codex 对话共 {(timing.total / 1000).toFixed(1)} 秒<br />
            启动 {timing.startup} ms · 准备会话 {timing.prepare} ms · 等待首字 {timing.first} ms
          </p>
        )}
      </div>
    </details>
  )
}

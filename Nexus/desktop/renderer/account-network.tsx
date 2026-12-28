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
        setFeedback('已保存')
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
      className="mt-3 border-t border-border pt-3"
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
          placeholder="留空跟随环境"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value)
            setFeedback('')
          }}
        />
        <div className="flex items-center gap-2">
          <div role="status" className="mr-auto min-w-0">
            {feedback && (
              <span
                className={`inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 font-medium tabular-nums ${failed ? 'bg-destructive/10 text-destructive' : 'bg-status-success-background text-status-success'}`}
                title={feedback}
              >
                <span className="size-1.5 shrink-0 rounded-full bg-current" />
                <span className="break-words">{feedback}</span>
              </span>
            )}
          </div>
          <Button
            size="sm"
            variant="outline"
            className="shrink-0"
            disabled={!!busy || !url.trim()}
            onClick={() => void run('test')}
          >
            {busy === 'test' ? '测试中…' : '测试连接'}
          </Button>
          <Button
            size="sm"
            className="shrink-0"
            disabled={!!busy || (url === saved && !failed)}
            onClick={() => void run('save')}
          >
            保存
          </Button>
        </div>
        {timing && (
          <details className="text-muted-foreground tabular-nums">
            <summary className="cursor-pointer">
              最近一次 Codex 响应 · {(timing.total / 1000).toFixed(1)} 秒
            </summary>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <span className="rounded-md bg-foreground/5 px-2">启动 {timing.startup} ms</span>
              <span className="rounded-md bg-foreground/5 px-2">准备 {timing.prepare} ms</span>
              <span className="rounded-md bg-foreground/5 px-2">首字 {timing.first} ms</span>
            </div>
          </details>
        )}
      </div>
    </details>
  )
}

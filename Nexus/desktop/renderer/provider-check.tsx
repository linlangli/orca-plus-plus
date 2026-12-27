import { useEffect, useState, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { ProfileInfo } from '../../protocol/profiles'
import { explain } from './session-state'
export function ProviderCheck({
  version,
  kind,
  profile
}: {
  version: number
  kind: 'anthropic' | 'responses' | 'relay'
  profile?: ProfileInfo
}) {
  const models = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<string[]>([])
  const [value, setValue] = useState(profile?.models.join(', ') ?? '')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [checked, setChecked] = useState<number>()
  const revision = useRef(version)
  useEffect(() => {
    revision.current = version
  }, [version])
  const selected = value.split(/[,，\s]+/).filter(Boolean)
  async function check(test: boolean) {
    const form = models.current?.form
    if (!form || busy) {
      return
    }
    const data = new FormData(form)
    setChecked(version)
    setBusy(true)
    setStatus('')
    setError('')
    setFound([])
    const endpoint = String(data.get('endpoint') ?? '').trim()
    const key = String(data.get('key') ?? '').trim() || undefined
    try {
      const ids = await window.nexus.probeProvider({
        provider: kind,
        endpoint,
        key,
        id: profile?.id,
        model: test ? selected[0] : undefined
      })
      if (revision.current !== version) {
        return
      }
      if (test) {
        setStatus(`${selected[0]} 已返回文本，工具能力未测试`)
      } else {
        setStatus(
          `发现 ${ids.length} 个模型，${kind === 'relay' && !selected.length ? `已选前 ${Math.min(80, ids.length)} 个` : '点击选择'}。尚未测试回复。`
        )
        setFound(ids)
        if (!selected.length) {
          setValue(kind === 'relay' ? ids.slice(0, 80).join(', ') : ids[0])
        }
      }
    } catch (reason) {
      if (revision.current === version) {
        setError(explain(reason))
      }
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Input
        ref={models}
        name="models"
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          setStatus('')
          setError('')
        }}
        readOnly={busy}
        required
        aria-label="模型 ID"
        placeholder="模型 ID，多个用逗号分隔"
      />
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => void check(false)}
        >
          {busy ? '正在检测…' : '检测连接并获取模型'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy || !selected.length}
          onClick={() => void check(true)}
        >
          测试首个模型 · 可能计费
        </Button>
      </div>
      {checked === version && status && (
        <p role="status" className="text-muted-foreground">
          {status}
        </p>
      )}
      {checked === version && error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {checked === version && !!found.length && (
        <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
          {found.map((id) => (
            <Button
              type="button"
              key={id}
              size="xs"
              variant={selected.includes(id) ? 'secondary' : 'ghost'}
              aria-pressed={selected.includes(id)}
              disabled={busy || (!selected.includes(id) && selected.length >= 80)}
              onClick={() => {
                setStatus('')
                setError('')
                setValue(
                  (selected.includes(id)
                    ? selected.filter((x) => x !== id)
                    : [...selected, id]
                  ).join(', ')
                )
              }}
            >
              {id}
            </Button>
          ))}
        </div>
      )}
    </>
  )
}

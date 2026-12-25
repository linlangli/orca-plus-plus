import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { ProfileAction, ProfileInfo } from '../../protocol/profiles'
import { explain } from './session-state'

export function ProfileForm({
  profile,
  save,
  close
}: {
  profile?: ProfileInfo
  save: (a: ProfileAction) => Promise<void>
  close: () => void
}) {
  const [kind, setKind] = useState<ProfileInfo['provider']>(profile?.provider ?? 'chatgpt')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const api = kind !== 'chatgpt'
  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) {
          return
        }
        const data = new FormData(e.currentTarget)
        const field = (key: string) => String(data.get(key) ?? '').trim()
        const name = field('name')
        const models = field('models')
          .split(/[,，\s]+/)
          .filter(Boolean)
        setBusy(true)
        try {
          await save(
            profile
              ? api
                ? { kind: 'editApi', name, id: profile.id, models, key: field('key') || undefined }
                : { kind: 'rename', name, id: profile.id }
              : kind === 'chatgpt'
                ? { kind: 'add', name, provider: kind }
                : {
                    kind: 'addApi',
                    name,
                    provider: kind,
                    endpoint: field('endpoint'),
                    models,
                    key: field('key')
                  }
          )
        } catch (err) {
          setError(explain(err))
          setBusy(false)
        }
      }}
    >
      {!profile && (
        <div className="flex gap-1">
          {(['chatgpt', 'responses', 'anthropic'] as const).map((p) => (
            <Button
              type="button"
              key={p}
              variant={kind === p ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => {
                setKind(p)
                setError('')
              }}
            >
              {{ chatgpt: 'ChatGPT', responses: 'Responses API', anthropic: 'Claude Code' }[p]}
            </Button>
          ))}
        </div>
      )}
      <Input
        required
        name="name"
        maxLength={32}
        defaultValue={profile?.name}
        placeholder="账户名称"
        aria-label="账户名称"
        autoFocus
      />
      {api && (
        <div key={kind} className="space-y-2">
          <Input
            name="endpoint"
            type="url"
            readOnly={!!profile}
            required
            aria-label="接口地址"
            placeholder="接口地址"
            defaultValue={
              profile?.endpoint ??
              (kind === 'responses' ? 'https://api.openai.com/v1' : 'https://api.anthropic.com')
            }
          />
          <Input
            name="key"
            type="password"
            autoComplete="off"
            required={!profile}
            aria-label="API Key"
            placeholder={profile ? '留空保留现有密钥' : 'API Key'}
          />
          <Input
            name="models"
            defaultValue={profile?.models.join(', ')}
            required
            aria-label="模型 ID"
            placeholder="模型 ID，多个用逗号分隔"
          />
          <p className="text-muted-foreground">
            {kind === 'responses'
              ? '使用 Codex，接口需支持 /responses。'
              : '使用本机 Claude Code，项目工具遵循会话权限。'}
            密钥保存在本机专用目录，消息将发往填写的地址。
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={close}>
          取消
        </Button>
        <Button type="submit" size="sm" disabled={busy}>
          {profile ? '保存' : api ? '添加账户' : '添加并登录'}
        </Button>
      </div>
    </form>
  )
}

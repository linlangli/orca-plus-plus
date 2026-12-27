import { shortName } from './account-name'
import { ProviderCheck } from './provider-check'
import { Power, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { profileIcons, iconOf } from './profile-icons'
import type { AccountState } from '../../protocol/account'
import { profileIcon, type ProfileAction, type ProfileInfo } from '../../protocol/profiles'
import { explain } from './session-state'

export function ProfileForm({
  profile,
  preset,
  pending,
  account,
  authorized,
  authorizing,
  login,
  save,
  close,
  remove
}: {
  profile?: ProfileInfo
  preset?: { name: string; endpoint: string }
  pending: boolean
  account?: AccountState
  authorized: boolean
  authorizing: boolean
  login: () => void
  save: (a: ProfileAction) => Promise<void>
  close: () => void
  remove?: () => void
}) {
  const [kind, setKind] = useState<ProfileInfo['provider']>(
    profile?.provider ?? (preset ? 'relay' : 'chatgpt')
  )
  const [error, setError] = useState('')
  const [version, bump] = useState(0)
  const [busy, setBusy] = useState(false)
  const agy = kind === 'antigravity'
  const [keyMode, setKeyMode] = useState(!!profile?.keyAuth)
  const api = kind !== 'chatgpt' && !agy
  return (
    <form
      className="mt-4 space-y-5"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy || authorizing) {
          return
        }
        const data = new FormData(e.currentTarget)
        const field = (key: string) => String(data.get(key) ?? '').trim()
        const name = field('name')
        const icon = profileIcon.parse(field('icon'))
        const models = field('models')
          .split(/[,，\s]+/)
          .filter(Boolean)
        setBusy(true)
        try {
          await save(
            profile
              ? api || (agy && keyMode)
                ? {
                    kind: 'editApi',
                    name,
                    icon,
                    id: profile.id,
                    models: agy ? ['default'] : models,
                    key: field('key') || undefined
                  }
                : { kind: 'rename', name, icon, id: profile.id }
              : kind === 'chatgpt' || kind === 'antigravity'
                ? {
                    kind: 'add',
                    name,
                    icon,
                    provider: kind,
                    key: agy && keyMode ? field('key') : undefined
                  }
                : {
                    kind: 'addApi',
                    icon,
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
      <fieldset disabled={busy || authorizing} className="min-w-0 space-y-4">
        {!profile && (
          <div className="grid grid-cols-2 gap-1">
            {(['chatgpt', 'relay', 'responses', 'anthropic', 'antigravity'] as const).map((p) => (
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
                {
                  {
                    chatgpt: 'ChatGPT',
                    relay: '中转站',
                    responses: 'Responses API',
                    anthropic: 'Claude Code',
                    antigravity: 'Antigravity'
                  }[p]
                }
              </Button>
            ))}
          </div>
        )}
        {profile &&
          !profile.disabled &&
          !api &&
          !(agy && keyMode) &&
          account?.status !== 'pending' &&
          !authorizing && (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-settings-detail font-medium"
                  title={account ? shortName(account.label) : undefined}
                >
                  {account ? shortName(account.label) : agy ? 'Antigravity' : 'ChatGPT'}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-2xs font-medium leading-4">
                  {authorized && account?.status === 'signedIn' && (
                    <span role="status" className="text-status-success">
                      已授权
                    </span>
                  )}
                  {account?.status === 'signedIn' ? (
                    <span className="rounded-md bg-foreground/10 px-2 py-0.5">
                      {account.detail || (agy ? 'Antigravity' : 'ChatGPT')}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      {account?.detail ?? (agy ? 'Antigravity' : 'ChatGPT')}
                    </span>
                  )}
                </p>
              </div>
              {account?.status !== 'external' && !(agy && account?.status === 'signedIn') && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="rounded-lg bg-foreground/10 text-xs hover:bg-foreground/15"
                  onClick={login}
                >
                  <RefreshCw className="size-3.5" />
                  {account?.status === 'signedOut'
                    ? agy
                      ? '登录 Google'
                      : '登录 ChatGPT'
                    : '重新授权登录'}
                </Button>
              )}
            </div>
          )}
        <fieldset className="space-y-1.5">
          <legend className="text-muted-foreground">账户图标</legend>
          <div className="flex gap-2">
            {profileIcon.options.map((value) => {
              const { Icon, label } = profileIcons[value]
              return (
                <label key={value} title={label} className="cursor-pointer">
                  <input
                    className="peer sr-only"
                    type="radio"
                    name="icon"
                    value={value}
                    defaultChecked={value === iconOf(profile)}
                    aria-label={label}
                  />
                  <span className="flex size-9 items-center justify-center rounded-lg bg-foreground/5 text-muted-foreground hover:bg-foreground/10 peer-checked:bg-foreground/15 peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                    <Icon className="size-5" />
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
        <label className="block space-y-1.5">
          <span className="text-muted-foreground">账户名称</span>
          <Input
            required
            name="name"
            maxLength={32}
            defaultValue={profile ? shortName(profile.name) : preset?.name}
            placeholder="账户名称"
            aria-label="账户名称"
            className="focus-visible:border-input focus-visible:ring-0"
            autoFocus
          />
        </label>
        {agy && (
          <div className="space-y-2">
            {!profile && (
              <div className="flex gap-1">
                {[false, true].map((useKey) => (
                  <Button
                    type="button"
                    size="sm"
                    key={String(useKey)}
                    variant={keyMode === useKey ? 'secondary' : 'ghost'}
                    onClick={() => setKeyMode(useKey)}
                  >
                    {useKey ? 'Gemini API Key' : 'Google 登录'}
                  </Button>
                ))}
              </div>
            )}
            {keyMode && (
              <Input
                type="password"
                name="key"
                required={!profile}
                autoComplete="off"
                aria-label="Gemini API Key"
                placeholder={profile ? '留空保留现有密钥' : 'Gemini API Key'}
              />
            )}
            <p className="text-muted-foreground">
              使用本机 agy，账户独立保存，模型和推理等级自动读取。
            </p>
          </div>
        )}
        {api && (
          <div key={kind} className="space-y-2">
            <Input
              name="endpoint"
              onChange={() => bump((v) => v + 1)}
              type="url"
              readOnly={!!profile}
              required
              aria-label="接口地址"
              placeholder={kind === 'relay' ? '中转站地址，如 https://example.com/v1' : '接口地址'}
              defaultValue={
                profile?.endpoint ??
                (kind === 'relay'
                  ? (preset?.endpoint ?? '')
                  : kind === 'responses'
                    ? 'https://api.openai.com/v1'
                    : 'https://api.anthropic.com')
              }
            />
            <Input
              name="key"
              onChange={() => bump((v) => v + 1)}
              type="password"
              autoComplete="off"
              required={!profile}
              aria-label="API Key"
              placeholder={profile ? '输入新 API Key，留空保留原密钥' : 'API Key'}
            />
            <ProviderCheck version={version} kind={kind} profile={profile} />
            <p className="text-muted-foreground">
              {kind === 'relay'
                ? '按模型自动选择 Claude Code、Gemini CLI 或 Codex，可在会话中切换。'
                : kind === 'responses'
                  ? '使用 Codex，接口需支持 /responses。'
                  : '使用本机 Claude Code，项目工具遵循会话权限。'}
              密钥保存在本机专用目录，消息将发往填写的地址。
            </p>
          </div>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!authorizing && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {profile ? (
            <div className="mr-auto flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="rounded-lg bg-foreground/10 text-xs hover:bg-foreground/15"
                disabled={busy || pending}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await save({ kind: 'enable', id: profile.id, enabled: !!profile.disabled })
                  } catch (reason) {
                    setError(explain(reason))
                    setBusy(false)
                  }
                }}
              >
                <Power className="size-3.5" />
                {profile.disabled ? '重新启用账户' : '停用账户'}
              </Button>
              {remove && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost-destructive"
                  className="rounded-lg bg-destructive/10 text-xs hover:bg-destructive/15"
                  disabled={busy}
                  onClick={remove}
                >
                  <Trash2 className="size-3.5" />
                  删除账户
                </Button>
              )}
            </div>
          ) : (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={close}>
              取消
            </Button>
          )}
          <Button type="submit" size="sm" className="rounded-lg px-4 text-xs" disabled={busy}>
            {profile ? '保存' : api || (agy && keyMode) ? '添加账户' : '添加并登录'}
          </Button>
        </div>
      )}
    </form>
  )
}

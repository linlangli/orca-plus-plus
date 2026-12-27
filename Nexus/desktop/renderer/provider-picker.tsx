import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { profileIcon, type ProfileInfo } from '../../protocol/profiles'
import { profileIcons } from './profile-icons'
type Provider = ProfileInfo['provider']
const choices = ['chatgpt', 'anthropic', 'antigravity', 'relay'] as const
export function ProviderPicker({
  kind,
  keyMode,
  choose
}: {
  kind: Provider
  keyMode: boolean
  choose: (p: Provider, key: boolean) => void
}) {
  const provider = kind === 'responses' ? 'chatgpt' : kind
  return (
    <>
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-2 text-muted-foreground">供应商</legend>
        {choices.map((id) => {
          const { Icon, label } = profileIcons[id]
          return (
            <Button
              key={id}
              type="button"
              variant="ghost"
              aria-label={label}
              aria-pressed={id === provider}
              onClick={() => {
                if (id !== provider) {
                  choose(id, id === 'relay')
                }
              }}
              className="h-11 justify-start gap-2.5 rounded-xl border border-border px-3 text-xs aria-pressed:border-foreground/50 aria-pressed:bg-foreground/5"
            >
              <Icon className="size-5" />
              {label}
              {id === provider && <Check className="ml-auto size-3.5" />}
            </Button>
          )
        })}
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-muted-foreground">接入方式</legend>
        {provider === 'relay' ? (
          <p className="flex items-center gap-2">
            <span className="rounded-md bg-foreground/10 px-2 py-1 font-medium">API Key</span>
            使用中转站地址和密钥接入多个模型
          </p>
        ) : (
          <div className="flex gap-1 rounded-lg bg-foreground/5 p-1">
            {[false, true].map((key) => (
              <Button
                key={String(key)}
                type="button"
                size="sm"
                variant="ghost"
                className="flex-1 text-xs text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
                aria-pressed={keyMode === key}
                onClick={() => choose(provider === 'chatgpt' && key ? 'responses' : provider, key)}
              >
                {key ? 'API Key' : '登录账号'}
              </Button>
            ))}
          </div>
        )}
      </fieldset>
    </>
  )
}
export function AccountIconPicker({ kind, profile }: { kind: Provider; profile?: ProfileInfo }) {
  const ProviderIcon = profileIcons[kind].Icon
  return (
    <details className="space-y-2">
      <summary className="cursor-pointer text-muted-foreground">自定义账户图标</summary>
      <div className="flex flex-wrap gap-2">
        {!profile?.icon && (
          <label title="使用账户类型图标" className="cursor-pointer">
            <input
              type="radio"
              name="icon"
              value=""
              defaultChecked
              aria-label="使用账户类型图标"
              className="peer sr-only"
            />
            <span className="flex size-9 items-center justify-center rounded-lg bg-foreground/5 peer-checked:bg-foreground/15 peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
              <ProviderIcon className="size-5" />
            </span>
          </label>
        )}
        {profileIcon.options.map((value) => {
          const { Icon, label } = profileIcons[value]
          return (
            <label key={value} title={label} className="cursor-pointer">
              <input
                className="peer sr-only"
                type="radio"
                name="icon"
                value={value}
                defaultChecked={value === profile?.icon}
                aria-label={label}
              />
              <span className="flex size-9 items-center justify-center rounded-lg bg-foreground/5 text-muted-foreground hover:bg-foreground/10 peer-checked:bg-foreground/15 peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                <Icon className="size-5" />
              </span>
            </label>
          )
        })}
      </div>
    </details>
  )
}

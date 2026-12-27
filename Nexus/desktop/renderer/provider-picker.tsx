import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { profileIcon, type ProfileInfo } from '../../protocol/profiles'
import { profileIcons } from './profile-icons'
type Provider = ProfileInfo['provider']
const choices = [
  ['chatgpt', '浏览器登录'],
  ['antigravity', 'Google 登录或 API Key'],
  ['responses', 'OpenAI API Key'],
  ['anthropic', 'Anthropic API Key'],
  ['relay', '通过一个接口使用多个模型']
] as const
export function ProviderPicker({
  kind,
  choose
}: {
  kind: Provider
  choose: (p: Provider) => void
}) {
  return (
    <fieldset className="grid grid-cols-2 gap-2">
      <legend className="mb-2 text-muted-foreground">账户类型</legend>
      {choices.map(([id, hint]) => {
        const { Icon, label } = profileIcons[id]
        return (
          <Button
            key={id}
            type="button"
            variant="ghost"
            aria-label={label}
            aria-pressed={id === kind}
            onClick={() => choose(id)}
            className={`h-auto min-h-14 justify-start gap-2 rounded-xl border border-border px-3 py-2 text-left whitespace-normal aria-pressed:border-foreground/50 aria-pressed:bg-foreground/5 ${id === 'relay' ? 'col-span-2' : ''}`}
          >
            <Icon className="size-5 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium">{label}</span>
              <span className="mt-0.5 block text-2xs font-normal text-muted-foreground">
                {hint}
              </span>
            </span>
            {id === kind && <Check className="size-3.5 shrink-0" />}
          </Button>
        )
      })}
    </fieldset>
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

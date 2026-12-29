import { useContext } from 'react'
import { ChevronRight, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AccountData } from './account-data'
import { accountName, emptyPersonal } from './account-name'
import { profileIcons, iconOf } from './profile-icons'
import { sourceOf } from '../../protocol/profiles'
import type { RouteState, Selection } from '../../protocol/routing'
import type { useRouting } from './model-picker'

export function accountChoice(
  p: RouteState['profiles'][number],
  choice: Selection,
  current?: Selection
): Selection {
  const match = p.models.find((m) => m.id === choice.model)
  return {
    profile: p.id,
    readOnly: current?.readOnly,
    chatEdit: current?.chatEdit,
    fullAccess: current?.fullAccess,
    model:
      match?.id ??
      (p.provider === 'chatgpt' || p.provider === 'antigravity' ? undefined : p.models[0]?.id),
    effort: choice.effort && match?.levels.includes(choice.effort) ? choice.effort : undefined
  }
}
export function PickerAccounts({
  routing,
  select
}: {
  routing: ReturnType<typeof useRouting>
  select: (choice: Selection) => void
}) {
  const { route, choice, quotas } = routing
  const data = useContext(AccountData)
  const current = route?.current
  function choose(p: RouteState['profiles'][number]) {
    if (choice.profile === p.id) {
      return
    }
    if (current?.profile === p.id) {
      select(current)
      return
    }
    select(accountChoice(p, choice, current))
  }
  return (
    <section aria-label="账户" className="min-w-0 border-r border-border bg-foreground/[0.03] p-2">
      <h3 className="flex h-8 items-center px-2 text-xs font-medium text-muted-foreground">账户</h3>
      <div className="max-h-64 space-y-1 overflow-y-auto pt-1">
        {route?.profiles.map((p) => {
          const state = quotas[sourceOf(p.id)]
          if (current?.profile !== p.id && emptyPersonal(p, state)) {
            return null
          }
          const profile = data?.profiles.find((item) => item.id === p.id)
          const Icon = profileIcons[iconOf(profile)].Icon
          const active = choice.profile === p.id
          const name = accountName(p, state)
          const subtitle =
            state?.status === 'signedOut'
              ? state.label
              : {
                  relay: '中转站',
                  chatgpt:
                    state?.status === 'signedIn'
                      ? (state.detail?.replace(/^ChatGPT /, '') ?? 'ChatGPT')
                      : 'ChatGPT',
                  responses: 'Responses API',
                  anthropic: 'Claude Code',
                  antigravity: 'Antigravity'
                }[p.provider]
          return (
            <Button
              key={p.id}
              variant="ghost"
              size="sm"
              aria-pressed={active}
              disabled={routing.saving}
              title={name}
              className="h-auto w-full justify-start gap-2 rounded-lg px-2 py-2 aria-pressed:bg-foreground/10"
              onClick={() => choose(p)}
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                <span className="flex max-w-full items-center gap-1">
                  <span className="truncate">{name}</span>
                  {route.preferred?.profile === p.id && (
                    <Star
                      aria-label="默认账户"
                      className="size-3 shrink-0 fill-current text-muted-foreground"
                    />
                  )}
                </span>
                <span className="max-w-full truncate text-2xs font-normal text-muted-foreground">
                  {subtitle}
                </span>
              </span>
              {active && <ChevronRight className="size-3 shrink-0" />}
            </Button>
          )
        })}
      </div>
    </section>
  )
}

import { accountName } from './account-name'
import { Button } from '@/components/ui/button'
import { sourceOf, engine } from '../../protocol/profiles'
import { accountChoice } from './picker-accounts'
import type { useRouting } from './model-picker'
import type { Session } from '../../protocol'
import { QuotaBadge } from './quota-badge'

export function RouteRecovery({
  session,
  routing
}: {
  session: Session
  routing: ReturnType<typeof useRouting>
}) {
  const { route, quotas, usage, provider } = routing
  if (!route) {
    return null
  }
  const exhausted =
    !routing.stale.includes(sourceOf(route.current.profile)) &&
    usage?.status === 'signedIn' &&
    (usage.remaining === 0 || usage.limits?.some((l) => l.remaining === 0))
  const reason = !provider
    ? '账户已停用或移除'
    : exhausted
      ? '账户额度已用完'
      : usage?.status === 'signedOut'
        ? '账户未登录'
        : usage?.status === 'unavailable'
          ? '暂时无法确认账户'
          : session.status === 'failed'
            ? '本轮失败'
            : null
  if (!reason) {
    return null
  }
  const candidates = route.profiles.filter((p) => {
    const status = quotas[sourceOf(p.id)]
    return (
      !routing.stale.includes(sourceOf(p.id)) &&
      p.id !== route.current.profile &&
      (status?.status === 'external' ||
        (status?.status === 'signedIn' &&
          status.remaining !== 0 &&
          !status.limits?.some((l) => l.remaining === 0)))
    )
  })
  if (!candidates.length && provider && !exhausted) {
    return null
  }
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      <span>
        {reason} · {candidates.length ? '换账户继续' : '请在账户管理中检查连接'}
      </span>
      {candidates.slice(0, 3).map((p) => {
        const next = accountChoice(p, route.current, route.current)
        return (
          <Button
            key={p.id}
            variant="ghost"
            size="xs"
            title={`${engine(p.provider, { model: next.model })} · ${next.model ?? '默认模型'}`}
            disabled={routing.saving}
            onClick={async () => {
              if (!(await routing.save(next))) {
                routing.setOpen(true)
              }
            }}
          >
            {accountName(p, quotas[sourceOf(p.id)])}
            <QuotaBadge compact usage={quotas[sourceOf(p.id)]} />
          </Button>
        )
      })}
    </div>
  )
}

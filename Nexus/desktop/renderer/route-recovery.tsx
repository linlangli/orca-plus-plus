import { accountName } from './account-name'
import { useContext } from 'react'
import { Button } from '@/components/ui/button'
import { sourceOf, engine } from '../../protocol/profiles'
import { BranchContext } from './branch-dialog'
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
  const branch = useContext(BranchContext)
  const { route, quotas, usage, provider } = routing
  if (!route || !branch) {
    return null
  }
  const exhausted =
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
        const model = p.models.find((m) => m.id === route.current.model) ?? p.models[0]
        return (
          <Button
            key={p.id}
            variant="ghost"
            size="xs"
            title={`${engine(p.provider, { model: model?.id })} · ${model?.id ?? '默认模型'}`}
            onClick={() =>
              branch({
                action: 'switch',
                choice: { profile: p.id, model: model?.id, readOnly: route.current.readOnly }
              })
            }
          >
            {accountName(p, quotas[sourceOf(p.id)])}
            <QuotaBadge compact usage={quotas[sourceOf(p.id)]} />
          </Button>
        )
      })}
    </div>
  )
}

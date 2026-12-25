import { UserRound, BriefcaseBusiness } from 'lucide-react'
import type { AccountAction, AccountState } from '../../protocol/account'
import { QuotaBadge } from './quota-badge'

export function AccountRow({
  source,
  state,
  action,
  stale
}: {
  source: string
  state?: AccountState
  stale: boolean
  action?: AccountAction
}) {
  const Icon = source === '个人' ? UserRound : BriefcaseBusiness
  const connected = state?.status === 'signedIn' || state?.status === 'external'
  const checking = !state || !!action
  const label = state?.status === 'unavailable' ? 'ChatGPT' : (state?.label ?? 'Codex')
  const plan =
    state?.status === 'signedIn'
      ? state.detail
      : state?.status === 'external'
        ? state.detail
        : undefined
  const status =
    action === 'login'
      ? '获取登录码'
      : action === 'cancel'
        ? '正在取消'
        : checking
          ? '正在检查'
          : stale
            ? '更新失败'
            : state?.status === 'external'
              ? '已配置'
              : connected
                ? '已连接'
                : state?.status === 'pending'
                  ? '等待授权'
                  : state?.status === 'signedOut'
                    ? '未登录'
                    : '连接失败'
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 py-3">
      <div
        title={source}
        className="flex w-12 shrink-0 flex-col items-center gap-0.5 text-2xs text-muted-foreground"
      >
        <Icon className="size-4" />
        <span className="max-w-full truncate">{source}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-settings-detail font-medium" title={label}>
          {label}
        </p>
        {connected && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-2xs font-medium leading-4">
            <span className="rounded-md bg-foreground/10 px-2 py-0.5">{plan || 'ChatGPT'}</span>
            <QuotaBadge usage={state} compact />
          </div>
        )}
      </div>
      <span
        role="status"
        className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-[3px] text-2xs font-medium leading-4 ${
          status === '已连接'
            ? 'bg-status-success-background text-status-success'
            : status === '更新失败' || status === '连接失败'
              ? 'bg-status-warning-background text-status-warning-foreground'
              : 'bg-foreground/10 text-muted-foreground'
        }`}
      >
        {status}
      </span>
    </div>
  )
}

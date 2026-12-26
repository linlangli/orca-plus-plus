import { profileIcons, iconOf } from './profile-icons'
import type { ProfileInfo } from '../../protocol/profiles'
import type { AccountAction, AccountState } from '../../protocol/account'
import { QuotaBadge } from './quota-badge'

export function AccountRow({
  preferred,
  profile,
  disabled,
  edit,
  state,
  action,
  stale
}: {
  preferred: boolean
  profile: ProfileInfo
  disabled: boolean
  edit: () => void
  state?: AccountState
  stale: boolean
  action?: AccountAction
}) {
  const source = profile.name
  const Icon = profileIcons[iconOf(profile)].Icon
  const connected = state?.status === 'signedIn' || state?.status === 'external'
  const checking = !state || !!action
  const label = state?.label ?? source
  const plan =
    state?.status === 'signedIn'
      ? state.detail
      : state?.status === 'external'
        ? state.detail
        : undefined
  const status = profile.disabled
    ? '已停用'
    : action === 'login'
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
                    ? state.label
                    : '连接失败'
  return (
    <button
      type="button"
      className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-accent disabled:cursor-default disabled:hover:bg-transparent"
      aria-label={`编辑账户 ${source}`}
      disabled={disabled}
      onClick={edit}
    >
      <span
        title={source}
        className="flex w-12 shrink-0 flex-col items-center gap-1.5 text-2xs text-muted-foreground"
      >
        <Icon className="size-5" />
        <span className="max-w-full truncate">{source}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-settings-detail font-medium" title={label}>
          {preferred && <span className="mr-1 text-2xs text-muted-foreground">默认</span>}
          {label}
        </span>
        {connected && (
          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-2xs font-medium leading-4">
            <span className="rounded-md bg-foreground/10 px-2 py-0.5">{plan || 'ChatGPT'}</span>
            <QuotaBadge usage={state} compact />
          </span>
        )}
      </span>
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
    </button>
  )
}

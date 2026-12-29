import { accountName, emptyPersonal } from './account-name'
import { profileIcons, iconOf } from './profile-icons'
import type { ProfileInfo } from '../../protocol/profiles'
import { isLogin, type AccountAction, type AccountState } from '../../protocol/account'
import { windowLabel } from './quota-badge'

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
  const source = accountName(profile, state)
  const Icon = profileIcons[iconOf(profile)].Icon
  const connected = state?.status === 'signedIn' || state?.status === 'external'
  const checking = !state || !!action

  if (!profile.disabled && emptyPersonal(profile, state) && !action) {
    return null
  }
  const plan =
    state?.status === 'signedIn'
      ? state.detail
      : state?.status === 'external'
        ? state.detail
        : undefined
  const status = profile.disabled
    ? '已停用'
    : isLogin(action)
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
  const windows =
    state?.status === 'signedIn'
      ? state.limits?.length
        ? state.limits.toSorted((a, b) => Number(b.minutes === 10080) - Number(a.minutes === 10080))
        : state.remaining !== undefined
          ? [{ minutes: state.minutes, remaining: state.remaining, reset: undefined }]
          : []
      : []
  const kind = plan && plan.length <= 24 ? plan : profileIcons[profile.provider].label
  const showLimits = connected && !profile.disabled && !action && !stale
  return (
    <button
      type="button"
      className={`${
        accountGrid
      } -mx-2 w-[calc(100%+1rem)] rounded-xl px-2 py-3 text-left transition-colors hover:bg-accent disabled:cursor-default disabled:hover:bg-transparent`}
      aria-label={`编辑账户 ${source}，${status}`}
      disabled={disabled}
      onClick={edit}
    >
      <span
        className="flex min-w-0 items-center gap-3 text-sm font-medium"
        title={state?.status === 'signedIn' ? state.label : profile.name}
      >
        <span className="relative shrink-0" title={status}>
          <Icon className="size-5.5" />
          {showLimits && (
            <span className="absolute -right-0.5 bottom-0 size-1.5 rounded-full bg-status-success ring-2 ring-popover" />
          )}
        </span>
        <span className="truncate">{source}</span>
        {preferred && <span className="-ml-1 shrink-0 text-2xs text-muted-foreground">默认</span>}
      </span>
      <span
        title={plan || kind}
        className="max-w-full truncate justify-self-start rounded-md bg-foreground/10 px-2 py-0.5 font-medium"
      >
        {kind}
      </span>
      <span
        className="grid grid-cols-2 items-center gap-2 whitespace-nowrap text-muted-foreground tabular-nums"
        role="status"
      >
        {showLimits && windows.length ? (
          windows.map((w, index) => (
            <span
              key={index}
              className={`flex min-w-0 items-center justify-center gap-1 rounded-md px-1.5 py-0.5 font-medium ${w.remaining < 20 ? 'bg-status-warning-background text-status-warning-foreground' : 'bg-theme-accent/10 text-theme-accent'}`}
              title={w.reset ? `${new Date(w.reset * 1000).toLocaleString()} 重置` : undefined}
            >
              <span className="truncate">
                {windowLabel(w.minutes) ||
                  (windows.length > 1 ? (index ? '次要' : '主要') : '剩余')}
              </span>
              <span>{w.remaining}%</span>
            </span>
          ))
        ) : (
          <span
            className="col-span-2 max-w-full truncate justify-self-start rounded-md bg-foreground/5 px-2 py-0.5"
            title={state?.label}
          >
            {showLimits ? (state?.status === 'external' ? '未提供额度' : '暂无额度数据') : status}
          </span>
        )}
      </span>
    </button>
  )
}
export const accountGrid = 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_11.5rem] items-center gap-3'

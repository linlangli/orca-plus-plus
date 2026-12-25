import type { AccountState } from '../../protocol/account'
export function windowLabel(minutes?: number) {
  return !minutes
    ? ''
    : minutes === 10080
      ? '每周'
      : minutes % 60 === 0
        ? `${minutes / 60} 小时`
        : `${minutes} 分钟`
}
export function QuotaBadge({
  usage,
  compact = false
}: {
  usage?: AccountState
  compact?: boolean
}) {
  const valid = usage?.status === 'signedIn'
  const remaining = valid ? usage.remaining : undefined
  const text =
    remaining !== undefined
      ? `剩余 ${remaining}%`
      : !usage
        ? '查询额度中…'
        : valid
          ? '暂无额度数据'
          : usage.status === 'external'
            ? '未提供额度'
            : usage.status === 'signedOut'
              ? '未登录'
              : usage.status === 'pending'
                ? '等待授权'
                : '额度查询失败'
  const period = valid ? windowLabel(usage.minutes) : ''
  const summary = valid
    ? usage.limits
        ?.map(
          (w) =>
            `${windowLabel(w.minutes)} 剩余 ${w.remaining}%${
              w.reset ? ` · ${new Date(w.reset * 1000).toLocaleString()} 重置` : ''
            }`
        )
        .join('\n')
    : undefined
  return (
    <span
      title={
        summary
          ? summary
          : valid && usage.minutes
            ? `额度周期 ${usage.minutes / 60} 小时`
            : usage?.status === 'unavailable'
              ? usage.detail
              : undefined
      }
      className={`shrink-0 rounded-md px-2 py-0.5 ${
        remaining !== undefined
          ? compact
            ? 'bg-theme-accent/10 text-theme-accent'
            : 'bg-status-success/10 text-status-success'
          : 'bg-foreground/10 text-muted-foreground'
      }`}
    >
      {text}
      {!compact && remaining !== undefined && period ? ` · ${period}` : ''}
    </span>
  )
}

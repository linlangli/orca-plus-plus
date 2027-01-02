import { ChevronUp } from 'lucide-react'
import type { AccountState } from '../../protocol/account'
export function windowLabel(minutes?: number) {
  if (!minutes) {
    return ''
  }
  if (minutes === 10080) {
    return '每周'
  }
  const day = 24 * 60
  if (minutes % day === 0) {
    return `${minutes / day} 天`
  }
  return minutes % 60 === 0 ? `${minutes / 60} 小时` : `${minutes} 分钟`
}
export function quotaWindows(usage?: AccountState) {
  if (usage?.status !== 'signedIn') {
    return []
  }
  if (usage.limits?.length) {
    return usage.limits
  }
  return usage.remaining === undefined
    ? []
    : [{ remaining: usage.remaining, minutes: usage.minutes, reset: undefined }]
}
export function QuotaBadge({
  usage,
  stale = false,
  interactive = false,
  compact = false
}: {
  usage?: AccountState
  stale?: boolean
  interactive?: boolean
  compact?: boolean
}) {
  if (stale) {
    return (
      <span
        className="inline-flex items-center gap-1 shrink-0 rounded-md bg-foreground/10 px-2 py-0.5 text-muted-foreground"
        title={interactive ? undefined : '上次刷新失败，稍后自动重试'}
      >
        额度待更新
      </span>
    )
  }
  const valid = usage?.status === 'signedIn'
  const limiting = valid
    ? usage.limits?.toSorted((a, b) => a.remaining - b.remaining)[0]
    : undefined
  const remaining = valid ? (limiting?.remaining ?? usage.remaining) : undefined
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
  const period = valid ? windowLabel(limiting?.minutes ?? usage.minutes) : ''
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
        interactive
          ? undefined
          : summary
            ? summary
            : valid && usage.minutes
              ? `额度周期 ${usage.minutes / 60} 小时`
              : usage?.status === 'unavailable'
                ? usage.detail
                : undefined
      }
      className={`inline-flex items-center gap-1 shrink-0 rounded-md px-2 py-0.5 ${
        remaining !== undefined
          ? remaining < 20
            ? 'bg-status-warning-background text-status-warning-foreground'
            : compact
              ? 'bg-theme-accent/10 text-theme-accent'
              : 'bg-status-success/10 text-status-success'
          : 'bg-foreground/10 text-muted-foreground'
      }`}
    >
      {text}
      {!compact && remaining !== undefined && period ? ` · ${period}` : ''}
      {interactive && <ChevronUp className="size-3 group-data-[state=open]:rotate-180" />}
    </span>
  )
}

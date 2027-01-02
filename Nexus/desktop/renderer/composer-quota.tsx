import { useContext, useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { sourceOf } from '../../protocol/profiles'
import type { RouteState } from '../../protocol/routing'
import { AccountData } from './account-data'
import { accountName } from './account-name'
import { profileIcons } from './profile-icons'
import { QuotaBadge, quotaWindows, windowLabel } from './quota-badge'

function localTime(timestamp: number, reset = false) {
  const date = new Date(timestamp)
  const today = new Date()
  const day =
    reset && date.toDateString() === today.toDateString()
      ? '今天'
      : date.toLocaleDateString('zh-CN', {
          year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
          month: 'long',
          day: 'numeric',
          weekday: reset ? 'short' : undefined
        })
  return `${day} ${date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}`
}

export function ComposerQuota({ profile }: { profile: RouteState['profiles'][number] }) {
  const data = useContext(AccountData)
  const [open, setOpen] = useState(false)
  if (!data) {
    return null
  }
  const source = sourceOf(profile.id)
  const usage = data.accounts[source]
  const stale = data.stale.includes(source)
  const windows = quotaWindows(usage).toSorted(
    (a, b) => (a.minutes ?? Infinity) - (b.minutes ?? Infinity)
  )
  const { Icon, label } = profileIcons[profile.provider]
  const plan =
    usage?.status === 'signedIn' && usage.detail && usage.detail.length <= 24 ? usage.detail : label
  const updated = usage?.updatedAt
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          size="xs"
          variant="ghost"
          aria-label="查看账户额度"
          className="group h-auto gap-0 p-0 text-xs font-normal"
        >
          <QuotaBadge interactive usage={usage} stale={stale} />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="账户额度"
        side="top"
        align="start"
        sideOffset={8}
        className="w-[324px] max-w-[calc(100vw-2rem)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-2xl bg-popover px-4 py-0 text-xs tabular-nums shadow-floating"
      >
        <header className="flex h-13 items-center gap-2 border-b border-border">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-foreground/10">
            <Icon className="size-4" />
          </span>
          <strong className="truncate text-sm font-medium">{accountName(profile, usage)}</strong>
          <span className="max-w-[55%] shrink-0 truncate rounded-md bg-foreground/10 px-2 py-0.5 text-popover-foreground">
            {plan}
          </span>
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label="关闭额度详情"
            className="-mr-1 ml-auto"
            onClick={() => setOpen(false)}
          >
            <X />
          </Button>
        </header>
        <div className="my-4 space-y-4">
          {stale && (
            <p role="status" className="text-status-warning-foreground">
              {windows.length ? '刷新失败，以下为上次获取的额度。' : '额度查询失败，请重试。'}
            </p>
          )}
          {!windows.length && !stale && (
            <p className="text-muted-foreground">
              {!usage || data.pending
                ? '正在查询额度…'
                : usage.status === 'signedOut'
                  ? '请先登录此账户'
                  : usage.status === 'pending'
                    ? '等待账户授权'
                    : '账户暂未提供额度数据'}
            </p>
          )}
          {windows.map((w, i) => {
            const period =
              windowLabel(w.minutes) || (windows.length > 1 ? (i ? '次要' : '主要') : '账户')
            const title = `${period}额度`
            return (
              <section key={title} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <strong className="text-settings-detail font-medium">{title}</strong>
                  <span className="text-muted-foreground">
                    剩余{' '}
                    <b className="text-settings-heading font-semibold text-popover-foreground">
                      {w.remaining}%
                    </b>
                  </span>
                </div>
                <div
                  role="meter"
                  aria-label={`${title}剩余`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={w.remaining}
                  className="h-1.5 overflow-hidden rounded-full bg-foreground/10"
                >
                  <div
                    style={{ width: `${w.remaining}%` }}
                    className={`h-full rounded-full ${stale ? 'bg-muted-foreground' : w.remaining < 20 ? 'bg-status-warning-foreground' : 'bg-status-success'}`}
                  />
                </div>
                <div className="flex flex-wrap justify-between gap-1 text-muted-foreground">
                  <span>已用 {Number((100 - w.remaining).toFixed(2))}%</span>
                  <span>
                    {w.reset ? `${localTime(w.reset * 1000, true)} 重置` : '未提供重置时间'}
                  </span>
                </div>
              </section>
            )
          })}
        </div>
        <footer className="flex h-11 items-center justify-between border-t border-border text-muted-foreground">
          <span aria-live="polite">
            {data.pending
              ? '正在更新…'
              : updated && windows.length
                ? `上次更新　${localTime(updated)}`
                : '暂无更新时间'}
          </span>
          <Button
            size="icon-sm"
            variant="ghost-muted"
            className="-mr-1"
            title="刷新额度"
            aria-label="刷新额度"
            disabled={data.pending || usage?.status === 'pending'}
            onClick={() => data.refresh(true, undefined, source)}
          >
            <RefreshCw className={data.pending ? 'animate-spin' : ''} />
          </Button>
        </footer>
      </PopoverContent>
    </Popover>
  )
}

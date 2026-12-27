import { IntegrationManager } from './integration-manager'
import { accountName, emptyPersonal } from './account-name'
import { sourceOf } from '../../protocol/profiles'
import { windowLabel } from './quota-badge'
import { AccountData } from './account-data'
import { useContext, useState } from 'react'
import { Blocks, ChevronDown, RefreshCw, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { iconOf, profileIcons } from './profile-icons'
import usageIcon from './usage.png'

function Quota() {
  const data = useContext(AccountData)
  if (!data) {
    return null
  }
  const { pending, refresh, failed } = data
  const accounts = data.profiles
    .filter((p) => !p.disabled)
    .flatMap((profile) => {
      const { id } = profile
      const source = sourceOf(id)
      const account = data.accounts[source]
      return account && !emptyPersonal(profile, account)
        ? [{ source, account, name: accountName(profile, account) }]
        : []
    })
  return (
    <>
      <div className="flex items-center justify-between px-2 text-xs font-medium">
        账户额度
        <Button
          aria-label="刷新额度"
          size="icon-sm"
          variant="ghost"
          disabled={pending}
          onClick={() => refresh()}
        >
          <RefreshCw className={pending ? 'animate-spin' : ''} />
        </Button>
      </div>
      {failed && <p className="px-2 text-status-warning-foreground">部分额度未更新</p>}
      {!accounts.length && (
        <p className="p-2 text-xs text-muted-foreground">
          {pending ? '正在查询…' : '暂无可用账户'}
        </p>
      )}
      {accounts.map(({ source, account: a, name }) => {
        if (source === 'secondary' && a.status === 'signedOut') {
          return null
        }
        const signedIn = a.status === 'signedIn'
        const limit =
          signedIn && a.remaining !== undefined
            ? `${a.remaining}%`
            : signedIn
              ? '暂无数据'
              : a.status === 'unavailable'
                ? '连接失败'
                : a.status === 'external'
                  ? '未提供额度'
                  : a.label
        const type = ((a.status === 'external' || signedIn) && a.detail) || 'Codex'
        const limits = signedIn
          ? a.limits?.toSorted((a, b) => (a.minutes ?? Infinity) - (b.minutes ?? Infinity))
          : undefined
        return (
          <div key={source} className="flex items-center gap-3 px-2 py-2.5 text-xs">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium" title={name}>
                {name}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <span
                  className="max-w-full shrink-0 truncate rounded-md border border-border px-1.5 py-0.5 text-2xs text-muted-foreground"
                  title={type}
                >
                  {type}
                </span>
                {a.status === 'external' && (
                  <span className="truncate text-2xs text-muted-foreground" title={a.label}>
                    {a.label}
                  </span>
                )}
              </div>
            </div>
            {limits?.length ? (
              <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap tabular-nums">
                {limits.map((w) => (
                  <span
                    key={w.minutes ?? w.reset}
                    className="inline-flex min-w-20 items-center justify-center gap-1.5 rounded-md bg-foreground/5 px-2 py-1"
                    title={
                      w.reset ? `${new Date(w.reset * 1000).toLocaleString()} 重置` : undefined
                    }
                  >
                    {!!w.minutes && (
                      <span className="text-muted-foreground">{windowLabel(w.minutes)}</span>
                    )}
                    <span className="font-medium">{w.remaining}%</span>
                  </span>
                ))}
              </div>
            ) : (
              <span className="max-w-40 truncate text-muted-foreground tabular-nums" title={limit}>
                {limit}
              </span>
            )}
          </div>
        )
      })}
    </>
  )
}
export function AccountFooter({
  alias,
  online,
  account
}: {
  alias: string
  online: boolean
  account: { label: string; show: () => void }
}) {
  const [manager, manage] = useState(false)
  const [open, setOpen] = useState(false)
  const data = useContext(AccountData)
  const Icon = profileIcons[iconOf(data?.profiles.find((p) => p.id === data.preferred))].Icon
  return (
    <div className="flex items-center gap-2 border-t border-border px-1 pt-3 text-xs font-semibold">
      {alias ? (
        <span className="truncate text-muted-foreground">Nexus · 远程</span>
      ) : (
        <>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                disabled={!online}
                aria-label="账户菜单"
                title={account.label}
                className="min-w-0 flex-1 justify-start gap-2 px-0.5"
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted">
                  <Icon className="size-4" />
                </span>
                <span className="truncate">{account.label}</span>
                <ChevronDown className="ml-auto text-muted-foreground" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="start"
              className="z-50 max-h-96 overflow-y-auto w-56 rounded-xl bg-popover p-1.5"
            >
              <p className="truncate px-2 py-2 text-xs text-muted-foreground" title={account.label}>
                {account.label}
              </p>
              <Button
                size="sm"
                variant="ghost"
                className="w-full justify-start"
                onClick={() => {
                  setOpen(false)
                  account.show()
                }}
              >
                <UserRound />
                账户管理
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="w-full justify-start"
                onClick={() => {
                  setOpen(false)
                  manage(true)
                }}
              >
                <Blocks />
                集成管理
              </Button>
            </PopoverContent>
          </Popover>
          {manager && <IntegrationManager close={() => manage(false)} />}
          <Popover>
            <PopoverTrigger asChild>
              <Button disabled={!online} aria-label="账户用量" size="icon-sm" variant="ghost">
                <img src={usageIcon} alt="" className="size-5 dark:invert" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="start"
              className="z-50 max-h-96 w-96 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl bg-popover p-2"
            >
              <Quota />
            </PopoverContent>
          </Popover>
        </>
      )}
    </div>
  )
}

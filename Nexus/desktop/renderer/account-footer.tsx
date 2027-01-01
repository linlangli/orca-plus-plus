import { IntegrationManager } from './integration-manager'
import { Consumption } from './consumption'
import { ProfileAvatar, shortUid } from './profile-avatar'
import { AccountData, availableAccount } from './account-data'
import { sourceOf } from '../../protocol/profiles'
import { useIdentity } from './identity-provider'
import { useEffect, useState, useContext } from 'react'
import { Blocks, ChevronDown, UserRound, Users, Network } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

import usageIcon from './usage.png'

export function AccountFooter({
  alias,
  online,
  access,
  account
}: {
  alias: string
  online: boolean
  access: () => void
  account: { show: () => void }
}) {
  useEffect(() => {
    const onlineAgain = () => void window.nexus.resetRadar(true).catch(() => undefined)
    window.addEventListener('online', onlineAgain)
    return () => window.removeEventListener('online', onlineAgain)
  }, [])
  const [manager, manage] = useState(false)
  const [usage, setUsage] = useState(false)
  const [open, setOpen] = useState(false)
  const { user, show } = useIdentity()
  const data = useContext(AccountData)
  const count = data?.profiles.filter((p) => {
    const source = sourceOf(p.id)
    return !p.disabled && !data.stale.includes(source) && availableAccount(data.accounts[source])
  }).length
  const badge =
    !alias && online && data ? (
      <span
        title="可用账户"
        className="ml-auto shrink-0 rounded-md bg-secondary px-1.5 py-0.5 text-2xs font-medium tabular-nums text-secondary-foreground"
      >
        {data.pending &&
        (!data.profiles.length ||
          data.profiles.some((p) => !p.disabled && !data.accounts[sourceOf(p.id)]))
          ? '检查中'
          : `${count} 可用`}
      </span>
    ) : null
  const items = [
    { title: '个人资料', Icon: UserRound, run: show },
    ...(!alias
      ? [
          { title: '账户管理', Icon: Users, run: account.show, disabled: !online },
          { title: '集成管理', Icon: Blocks, run: () => manage(true), disabled: !online }
        ]
      : []),
    { title: '远程访问', Icon: Network, run: access }
  ]
  return (
    <div className="flex items-center gap-1 border-t border-border pt-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            aria-label="账户菜单"
            title={`${user.name} · UID ${shortUid(user.uid)}`}
            className="@container h-12 min-w-0 flex-1 justify-start gap-1.5 px-1 has-[>svg]:px-1"
          >
            <ProfileAvatar name={user.name} avatar={user.avatar} />
            <span className="min-w-0 text-left">
              <span className="block truncate">{user.name}</span>
              <span className="block truncate font-mono text-2xs font-normal text-muted-foreground">
                <span className="@[150px]:inline hidden">UID </span>
                {shortUid(user.uid)}
              </span>
            </span>
            {badge ?? <ChevronDown className="ml-auto size-3.5 text-muted-foreground" />}
          </Button>
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="z-50 w-56 rounded-xl bg-popover p-1.5">
          {items.map(({ title, Icon, run, disabled }) => (
            <Button
              key={title}
              disabled={disabled}
              size="sm"
              variant="ghost"
              className="w-full justify-start"
              onClick={() => {
                setOpen(false)
                run()
              }}
            >
              <Icon />
              {title}
              {title === '账户管理' && badge}
            </Button>
          ))}
        </PopoverContent>
      </Popover>
      {!alias && (
        <>
          {manager && <IntegrationManager close={() => manage(false)} />}
          <Popover open={usage} onOpenChange={setUsage}>
            <PopoverTrigger asChild>
              <Button
                disabled={!online}
                aria-label="消费详情"
                title="消费详情"
                size="icon-sm"
                variant="ghost"
              >
                <img src={usageIcon} alt="" className="size-5 dark:invert" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="start"
              className="z-50 max-h-[var(--radix-popover-content-available-height)] w-[374px] has-[.reset-radar]:w-[490px] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl bg-popover px-4 py-3"
            >
              <Consumption close={() => setUsage(false)} />
            </PopoverContent>
          </Popover>
        </>
      )}
    </div>
  )
}

import { IntegrationManager } from './integration-manager'
import { Consumption } from './consumption'
import { AccountData } from './account-data'
import { useContext, useEffect, useState } from 'react'
import { Blocks, ChevronDown, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { iconOf, profileIcons } from './profile-icons'
import usageIcon from './usage.png'

export function AccountFooter({
  alias,
  online,
  account
}: {
  alias: string
  online: boolean
  account: { label: string; show: () => void }
}) {
  useEffect(() => {
    const onlineAgain = () => void window.nexus.resetRadar(true).catch(() => undefined)
    window.addEventListener('online', onlineAgain)
    return () => window.removeEventListener('online', onlineAgain)
  }, [])
  const [manager, manage] = useState(false)
  const [usage, setUsage] = useState(false)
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

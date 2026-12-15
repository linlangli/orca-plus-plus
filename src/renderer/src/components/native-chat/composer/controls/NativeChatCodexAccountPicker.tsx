import { useEffect, useState } from 'react'
import { UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { getCodexAccountDisplayLabel } from '../../../../../../shared/agent-accounts/codex-account-display-label'
import { getManagedAccountDisplayName } from '../../../../../../shared/agent-accounts/managed-account-display-names'
import { openNativeChatAccountUsageModal } from '../../usage/native-chat-account-usage-modal'

function SystemCodexAccountLabel(): React.JSX.Element {
  const t = useTranslate()
  const [label, setLabel] = useState<string>()
  useEffect(() => {
    let disposed = false
    void window.api.codexAccounts
      .list()
      .then(({ systemDefault }) => {
        if (!disposed && systemDefault?.email) {
          const { email, workspaceLabel } = systemDefault
          setLabel(getCodexAccountDisplayLabel({ id: 'system', email, workspaceLabel }, []))
        }
      })
      .catch(() => {
        // Keep the system default selectable when its identity is unavailable.
      })
    return () => {
      disposed = true
    }
  }, [])
  return <>{label ?? t('chatAccount.system', 'System default')}</>
}

export function NativeChatCodexAccountPicker({
  sessionId,
  usage,
  working
}: {
  sessionId: string
  usage: boolean
  working: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const [pending, setPending] = useState(false)
  const settings = useAppStore((s) => s.settings)
  const select = window.api?.codexAccounts?.selectChat
  if (!settings || !select) {
    return null
  }
  const pinned = settings.codexChatAccountIds?.[sessionId]
  const accounts = settings.codexManagedAccounts
    .filter((a) => a.managedHomeRuntime !== 'wsl')
    .map((a) => ({
      ...a,
      displayName: getManagedAccountDisplayName(settings.managedAccountDisplayNames, 'codex', a.id)
    }))
  if (!accounts.length && !pinned) {
    return null
  }
  const active =
    settings.activeCodexManagedAccountIdsByRuntime?.host ?? settings.activeCodexManagedAccountId
  const globalAccount = accounts.find((a) => a.id === active)
  const current = pinned ? accounts.find((a) => a.id === pinned) : globalAccount
  const label = current
    ? getCodexAccountDisplayLabel(current, accounts)
    : pinned
      ? t('chatAccount.missing', 'Account unavailable')
      : t('chatAccount.system', 'System default')
  const title = t('chatAccount.title', 'Codex account for this chat')
  const change = async (id: string) => {
    if (pending || id === (pinned ?? '')) {
      return
    }
    setPending(true)
    try {
      await select(sessionId, id || null)
      await useAppStore.getState().fetchSettings()
      if (working) {
        toast.info(
          t('chatAccount.next', 'The new account will be used after the current work finishes.')
        )
      }
    } catch {
      toast.error(t('chatAccount.failed', 'Could not switch this chat’s Codex account.'))
    }
    setPending(false)
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={pending}
          aria-label={`${title} · ${label}`}
          title={`${title} · ${label}`}
          className="max-w-32"
        >
          <UserRound size={14} />
          <span data-composer-label className="truncate">
            {current?.displayName || current?.email || label}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="max-w-sm">
        <DropdownMenuLabel>{title}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={pinned === globalAccount?.id ? '' : (pinned ?? '')}
          onValueChange={(id) => void change(id)}
        >
          <DropdownMenuRadioItem value="">
            <span className="truncate">
              {globalAccount ? (
                getCodexAccountDisplayLabel(globalAccount, accounts)
              ) : (
                <SystemCodexAccountLabel />
              )}
            </span>
          </DropdownMenuRadioItem>
          {accounts
            .filter((account) => account !== globalAccount)
            .map((account) => (
              <DropdownMenuRadioItem key={account.id} value={account.id}>
                <span className="truncate">{getCodexAccountDisplayLabel(account, accounts)}</span>
              </DropdownMenuRadioItem>
            ))}
        </DropdownMenuRadioGroup>
        {usage && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() =>
                openNativeChatAccountUsageModal({ sessionId, target: { kind: 'local' } })
              }
            >
              {t('components.native-chat.usage.title', 'Codex usage')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

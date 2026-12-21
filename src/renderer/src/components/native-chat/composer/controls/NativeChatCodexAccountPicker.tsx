// @protected-copy scope=file
import { useRelays } from '@/components/settings/relays/use-relays'
import { isCodexRelayId } from '../../../../../../shared/agent-accounts/codex/codex-relay'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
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
  const { relays } = useRelays()
  const [confirmId, setConfirmId] = useState<string>()
  const confirming = relays.find((row) => row.id === confirmId)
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
  if (!accounts.length && !pinned && !window.api.relays) {
    return null
  }
  const active =
    settings.activeCodexManagedAccountIdsByRuntime?.host ?? settings.activeCodexManagedAccountId
  const globalAccount = accounts.find((a) => a.id === active)
  const current = pinned ? accounts.find((a) => a.id === pinned) : globalAccount
  const relay = relays.find((row) => row.id === pinned)
  const label =
    relay?.name ??
    (current
      ? getCodexAccountDisplayLabel(current, accounts)
      : pinned
        ? t('chatAccount.missing', 'Account unavailable')
        : t('chatAccount.system', 'System default'))
  const title = t('chatAccount.title', 'Provider for this chat')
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
    <>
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
              {!current && !pinned ? (
                <SystemCodexAccountLabel />
              ) : (
                current?.displayName || current?.email || label
              )}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="max-w-sm">
          <DropdownMenuLabel>{title}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={pinned === globalAccount?.id ? '' : (pinned ?? '')}
            onValueChange={(id) =>
              isCodexRelayId(id) && id !== pinned ? setConfirmId(id) : void change(id)
            }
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
            {relays.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>
                  {t('chatAccount.relays', 'Third-party relays')}
                </DropdownMenuLabel>
                {relays.map((row) => (
                  <DropdownMenuRadioItem key={row.id} value={row.id}>
                    <span className="truncate" title={row.baseUrl}>
                      {row.name}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </>
            )}
          </DropdownMenuRadioGroup>
          {window.api.relays && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  const store = useAppStore.getState()
                  store.openSettingsTarget({ pane: 'relays', repoId: null })
                  store.openSettingsPage()
                }}
              >
                {t('chatAccount.manage', 'Manage relays')}
              </DropdownMenuItem>
            </>
          )}
          {usage && !isCodexRelayId(pinned) && (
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
      {confirming && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setConfirmId(undefined)
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="break-words">
                {t('chatAccount.switch', 'Use {{name}} for this chat?', { name: confirming.name })}
              </DialogTitle>
              <DialogDescription className="break-words">
                {t(
                  'chatAccount.history',
                  'Future messages, chat history and tool output may be sent to {{url}}. Continue only if you trust this provider.',
                  { url: confirming.baseUrl }
                )}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirmId(undefined)}>
                {t('chatAccount.cancel', 'Cancel')}
              </Button>
              <Button
                onClick={() => {
                  setConfirmId(undefined)
                  void change(confirming.id)
                }}
              >
                {t('chatAccount.use', 'Switch relay')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

import { accountName } from './account-name'
import { sourceOf } from '../../protocol/profiles'
import { useState } from 'react'
import { AccountDialog } from './account-dialog'
import { useAccountData } from './account-data'

export function useLocalAccount(hostId?: string) {
  const data = useAccountData(hostId)
  const [source, setSource] = useState<'sidebar' | 'composer'>()
  const state = data.accounts.usage
  const preferred = data.profiles.find((p) => p.id === data.preferred && !p.disabled)
  const current = data.accounts[sourceOf(preferred?.id ?? 'default')]
  const name = preferred ? accountName(preferred, current) : 'Codex'
  const label =
    current?.status === 'signedIn' || current?.status === 'external'
      ? name
      : current?.status === 'unavailable'
        ? `${name} · 待连接`
        : current
          ? `${name} · ${current.label}`
          : name
  function ready() {
    if (!hostId || !state || (state.status !== 'signedOut' && state.status !== 'pending')) {
      return true
    }
    setSource('composer')
    return false
  }
  return {
    data,
    label,
    show: () => setSource('sidebar'),
    ready,
    dialog:
      hostId && source ? (
        <AccountDialog
          key={hostId}
          data={data}
          fromComposer={source === 'composer'}
          onClose={() => setSource(undefined)}
        />
      ) : null
  }
}

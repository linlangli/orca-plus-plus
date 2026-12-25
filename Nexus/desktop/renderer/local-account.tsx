import { useState } from 'react'
import { AccountDialog } from './account-dialog'
import { useAccountData } from './account-data'

export function useLocalAccount(hostId?: string) {
  const data = useAccountData(hostId)
  const [source, setSource] = useState<'sidebar' | 'composer'>()
  const state = data.accounts.usage
  function ready() {
    if (!hostId || !state || (state.status !== 'signedOut' && state.status !== 'pending')) {
      return true
    }
    setSource('composer')
    return false
  }
  return {
    data,
    label: state?.status === 'unavailable' ? '个人 · 待连接' : (state?.label ?? 'Codex'),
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

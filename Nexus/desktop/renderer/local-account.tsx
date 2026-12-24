import { lazy, Suspense, useEffect, useState } from 'react'
import type { AccountState } from '../../protocol/account'
const AccountDialog = lazy(async () => ({
  default: (await import('./account-dialog')).AccountDialog
}))

export function useLocalAccount(hostId?: string) {
  const [account, setAccount] = useState<{ hostId: string; state: AccountState }>()
  const [source, setSource] = useState<'sidebar' | 'composer'>()
  const state = account?.hostId === hostId ? account?.state : undefined
  useEffect(() => {
    if (!hostId || source) {
      return
    }
    let live = true
    let lastCheck = -Infinity
    const refresh = () => {
      const now = performance.now()
      if (now - lastCheck < 30_000) {
        return
      }
      lastCheck = now
      const update = (state: AccountState) => {
        if (live && now === lastCheck) {
          setAccount({ hostId, state })
        }
      }
      void window.nexus
        .account('status')
        .then(update, () => update({ status: 'unavailable', label: '账户不可用' }))
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      live = false
      window.removeEventListener('focus', refresh)
    }
  }, [hostId, source])
  function ready() {
    if (!hostId || state?.status === 'external' || state?.status === 'signedIn') {
      return true
    }
    setSource('composer')
    return false
  }
  return {
    label: state?.label ?? 'Codex',
    show: () => setSource('sidebar'),
    ready,
    dialog:
      hostId && source ? (
        <Suspense fallback={null}>
          <AccountDialog
            key={hostId}
            fromComposer={source === 'composer'}
            onClose={() => setSource(undefined)}
            onChange={(state) => setAccount({ hostId, state })}
          />
        </Suspense>
      ) : null
  }
}

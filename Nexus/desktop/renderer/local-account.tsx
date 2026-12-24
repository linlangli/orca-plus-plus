import { lazy, Suspense, useEffect, useState } from 'react'
import type { AccountState } from '../../protocol/account'
const AccountDialog = lazy(async () => ({
  default: (await import('./account-dialog')).AccountDialog
}))

export function useLocalAccount(hostId?: string) {
  const [state, setState] = useState<AccountState>()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!hostId) {
      return
    }
    let live = true
    void window.nexus
      .account('status')
      .then((s) => {
        if (live) {
          setState(s)
        }
      })
      .catch(() => {
        if (live) {
          setState({ status: 'unavailable', label: '账户不可用' })
        }
      })
    return () => {
      live = false
    }
  }, [hostId])
  const show = () => setOpen(true)
  function ready() {
    if (!hostId || state?.status === 'external' || state?.status === 'signedIn') {
      return true
    }
    show()
    return false
  }
  return {
    label: state?.label ?? 'Codex',
    show,
    ready,
    dialog:
      hostId && open ? (
        <Suspense fallback={null}>
          <AccountDialog onClose={() => setOpen(false)} onChange={setState} />
        </Suspense>
      ) : null
  }
}

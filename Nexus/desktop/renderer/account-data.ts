import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import type { AccountState } from '../../protocol/account'

type Source = 'usage' | 'secondary'
type Accounts = Partial<Record<Source, AccountState>>
const lifetime = 5 * 60_000
export function useAccountData(hostId?: string) {
  const [data, setData] = useState<{
    hostId?: string
    accounts: Accounts
    failed: Source[]
    pending: boolean
  }>({ accounts: {}, failed: [], pending: false })
  const request = useRef({ hostId, expires: 0, pending: false })
  const accounts = data.hostId === hostId ? data.accounts : {}
  const refresh = useCallback(
    (force = true) => {
      if (!hostId) {
        return
      }
      const prev = request.current
      if (prev.hostId === hostId && (prev.pending || (!force && Date.now() < prev.expires))) {
        return
      }
      const task = { hostId, expires: 0, pending: true }
      request.current = task
      setData((last) => ({
        hostId,
        accounts: last.hostId === hostId ? last.accounts : {},
        pending: true,
        failed: []
      }))
      const load = async (source: Source) => {
        const state = await window.nexus
          .account(source)
          .catch((): AccountState => ({ status: 'unavailable', label: '查询失败' }))
        if (request.current !== task) {
          return
        }
        setData((last) => {
          const failed = state.status === 'unavailable'
          const keep = failed && last.accounts[source]?.status === 'signedIn'
          return {
            ...last,
            failed: failed ? [...last.failed, source] : last.failed,
            accounts: keep ? last.accounts : { ...last.accounts, [source]: state }
          }
        })
      }
      void Promise.all([load('usage'), load('secondary')]).then(() => {
        if (request.current !== task) {
          return
        }
        task.pending = false
        task.expires = Date.now() + lifetime
        setData((last) => ({ ...last, pending: false }))
      })
    },
    [hostId]
  )
  const update = (state: AccountState) => {
    request.current = { hostId, expires: Date.now() + lifetime, pending: false }
    setData((last) => ({
      hostId,
      accounts: { ...last.accounts, usage: state },
      pending: false,
      failed: []
    }))
    if (state.status === 'signedIn') {
      refresh()
    }
  }
  const waiting = accounts.usage?.status === 'pending'
  useEffect(() => {
    if (!hostId || waiting) {
      return
    }
    const check = () => refresh(false)
    check()
    const timer = window.setInterval(check, 30_000)
    window.addEventListener('focus', check)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [hostId, waiting, refresh])
  return {
    accounts,
    refresh,
    update,
    pending: data.pending,
    failed: data.failed.length > 0,
    stale: data.failed
  }
}
export const AccountData = createContext<ReturnType<typeof useAccountData> | null>(null)

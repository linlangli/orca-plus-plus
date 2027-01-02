import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import type { AccountState } from '../../protocol/account'

import { sourceOf, type ProfileInfo, type ProfileAction } from '../../protocol/profiles'
type Source = string
type Accounts = Partial<Record<Source, AccountState & { updatedAt?: number }>>
export function availableAccount(state?: AccountState) {
  return (
    state?.status === 'external' ||
    (state?.status === 'signedIn' &&
      state.remaining !== 0 &&
      !state.limits?.some((l) => l.remaining === 0))
  )
}
const lifetime = 5 * 60_000
export function useAccountData(hostId?: string) {
  const [profiles, setProfiles] = useState<ProfileInfo[]>([])
  const [preferred, setPreferred] = useState('default')
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<{
    hostId?: string
    accounts: Accounts
    failed: Source[]
    pending: boolean
  }>({ accounts: {}, failed: [], pending: false })
  const request = useRef({ hostId, expires: 0, pending: false })
  const accounts = data.hostId === hostId ? data.accounts : {}
  const refresh = useCallback(
    (force = true, known?: ProfileInfo[], only?: Source) => {
      if (!hostId) {
        return
      }
      const prev = request.current
      if (prev.hostId === hostId && (prev.pending || (!force && Date.now() < prev.expires))) {
        return
      }
      const expires = Date.now() + lifetime
      const task = {
        hostId,
        expires: only ? Math.min(prev.expires, expires) : expires,
        pending: true
      }
      request.current = task
      setData((last) => ({
        hostId,
        accounts: last.hostId === hostId ? last.accounts : {},
        pending: true,
        failed: last.hostId === hostId ? last.failed : []
      }))
      const load = async (source: Source, agy: boolean) => {
        const state = await window.nexus
          .account('usage', source === 'usage' ? 'default' : source)
          .catch((): AccountState => ({ status: 'unavailable', label: '查询失败' }))
        if (request.current !== task) {
          return
        }
        const now = Date.now()
        if (state.status === 'signedIn') {
          for (const window of state.limits ?? []) {
            if (window.reset && window.reset * 1000 > now) {
              task.expires = Math.min(task.expires, window.reset * 1000)
            }
          }
        } else if (state.status === 'unavailable') {
          task.expires = Math.min(task.expires, now + 60_000)
        }
        if (agy) {
          setRevision((v) => v + 1)
        }
        setData((last) => {
          const failed = state.status === 'unavailable'
          const keep = failed && last.accounts[source]?.status === 'signedIn'
          return {
            ...last,
            failed: failed
              ? [...new Set([...last.failed, source])]
              : last.failed.filter((id) => id !== source),
            accounts: keep
              ? last.accounts
              : { ...last.accounts, [source]: { ...state, updatedAt: failed ? undefined : now } }
          }
        })
      }
      void (async () => {
        const [list, overview] = await Promise.all([
          known ?? window.nexus.profiles({ kind: 'list' }),
          window.nexus.accountOverview().catch(() => undefined)
        ])
        if (request.current !== task) {
          return
        }
        setPreferred(overview?.preferred ?? 'default')
        setProfiles(list)
        setData((last) => ({
          ...last,
          failed: last.failed.filter((id) => list.some((p) => sourceOf(p.id) === id))
        }))
        const queue = only ? list.filter((p) => sourceOf(p.id) === only) : [...list]
        const worker = async () => {
          while (queue.length && request.current === task) {
            const p = queue.shift()!
            await load(sourceOf(p.id), p.provider === 'antigravity')
          }
        }
        await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker))
      })()
        .catch(() => {
          if (request.current === task) {
            task.expires = Date.now() + 60_000
            setData((last) => ({
              ...last,
              failed: [...new Set(['usage', ...Object.keys(last.accounts)])]
            }))
          }
        })
        .then(() => {
          if (request.current !== task) {
            return
          }
          task.pending = false
          setData((last) => ({ ...last, pending: false }))
        })
    },
    [hostId]
  )
  const update = (state: AccountState, source = 'usage') => {
    request.current = { hostId, expires: Date.now() + lifetime, pending: false }
    setData((last) => ({
      hostId,
      accounts: { ...last.accounts, [source]: state },
      pending: false,
      failed: last.failed.filter((id) => id !== source)
    }))
    if (state.status === 'signedIn') {
      setRevision((v) => v + 1)
      refresh()
    }
  }
  const waiting = Object.values(accounts).some((a) => a?.status === 'pending')
  async function manage(action: ProfileAction) {
    const list = await window.nexus.profiles(action)
    setData((last) => ({
      ...last,
      accounts: Object.fromEntries(
        Object.entries(last.accounts).filter(([id]) =>
          list.some((p) => sourceOf(p.id) === id && !p.disabled)
        )
      )
    }))
    setProfiles(list)
    setRevision((v) => v + 1)
    request.current = { hostId, expires: 0, pending: false }
    if (action.kind === 'add' && !action.key) {
      const profile = list.at(-1)
      if (!profile) {
        throw new Error('未找到新增账户')
      }
      update({ status: 'signedOut', label: '未登录' }, sourceOf(profile.id))
    } else {
      refresh(true, list)
    }
    return list
  }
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
    profiles,
    preferred,
    setPreferred,
    manage,
    revision,
    refresh,
    update,
    pending: data.pending,
    failed: data.failed.length > 0,
    stale: data.failed
  }
}
export const AccountData = createContext<ReturnType<typeof useAccountData> | null>(null)

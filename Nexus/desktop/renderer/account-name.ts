import type { AccountState } from '../../protocol/account'

export function accountName(profile: { id: string; name: string }, state?: AccountState) {
  const name = profile.name.trim()
  const placeholder =
    (profile.id === 'default' && name === '个人') || (profile.id === 'secondary' && name === '托管')
  if (placeholder && state?.status === 'signedIn' && state.label.includes('@')) {
    return shortName(state.label)
  }
  return shortName(name)
}
export function shortName(value: string) {
  return value.replace(/@[^\s)）]+/gu, '').trim() || '账户'
}
export function emptyPersonal(profile: { id: string; name: string }, state?: AccountState) {
  return (
    profile.id === 'default' &&
    profile.name === '个人' &&
    state?.status === 'signedOut' &&
    state.label === '未登录'
  )
}

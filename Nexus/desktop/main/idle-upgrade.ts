import type { localEndpoint } from '../../client/local'
import { local } from '../../client/local'
import { accessState, networkVersion } from '../../protocol/tailnet'
import { setTimeout as delay } from 'node:timers/promises'

export async function upgradeIdle(target: ReturnType<typeof localEndpoint>) {
  const state = accessState.parse(
    await local({ method: 'network', action: { kind: 'status' } }, target)
  )
  if (state.managed || !state.networkVersion || state.networkVersion >= networkVersion) {
    return 'current'
  }
  if (state.devices.some((d) => d.online || d.status === 'pending')) {
    return 'later'
  }
  try {
    await local({ method: 'shutdown' }, target)
  } catch {
    return 'later'
  }
  await delay(350)
  return 'restart'
}

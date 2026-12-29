import { randomBytes } from 'node:crypto'

import { pairingMinutes, type PairingMinutes } from '../protocol/tailnet'

export function pairingLink() {
  let minutes: PairingMinutes = pairingMinutes[0]
  let active: { ticket: string; expires: number } | undefined
  function reset(next = minutes) {
    minutes = next
    active = undefined
  }
  function consume(ticket: string) {
    if (!active || active.expires <= Date.now() || active.ticket !== ticket) {
      return false
    }
    reset()
    return true
  }
  function get(origin: string) {
    if (!active || active.expires <= Date.now()) {
      active = { ticket: randomBytes(24).toString('hex'), expires: Date.now() + minutes * 60_000 }
    }
    return { url: `${origin}/#${active.ticket}`, expires: active.expires, minutes }
  }
  return { get, consume, reset }
}

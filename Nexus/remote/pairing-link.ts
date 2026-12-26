import { randomBytes } from 'node:crypto'

export function pairingLink() {
  let active: { ticket: string; expires: number } | undefined
  function reset() {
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
      active = { ticket: randomBytes(24).toString('hex'), expires: Date.now() + 300000 }
    }
    return { url: `${origin}/#${active.ticket}`, expires: active.expires }
  }
  return { get, consume, reset }
}

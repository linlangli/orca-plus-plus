import type { AccountOverview } from '../../../protocol/profiles'

export let lastTiming: AccountOverview['timing']

export function measureTurn() {
  const start = performance.now()
  const elapsed = () => Math.round(performance.now() - start)
  let startup = 0,
    turn = 0,
    first: number | undefined
  return {
    ready() {
      startup = elapsed()
    },
    turn() {
      turn = elapsed()
    },
    delta() {
      first ??= elapsed()
    },
    finish() {
      if (first !== undefined) {
        lastTiming = { startup, prepare: turn - startup, first: first - turn, total: elapsed() }
      }
    }
  }
}

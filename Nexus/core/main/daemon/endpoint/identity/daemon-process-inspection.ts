import type { ProcessSignalEvidence } from './daemon-incarnation-evidence-types'

export function inspectProcessSignal(pid: number): ProcessSignalEvidence {
  try {
    process.kill(pid, 0)
    return 'occupied'
  } catch (error) {
    if (hasErrorCode(error, 'ESRCH')) {
      return 'missing'
    }
    if (hasErrorCode(error, 'EPERM')) {
      return 'permission_denied'
    }
    return 'unavailable'
  }
}

/** EPERM counts as alive: it proves some process holds the PID. */
export function isProcessAlive(pid: number): boolean {
  const signal = inspectProcessSignal(pid)
  return signal === 'occupied' || signal === 'permission_denied'
}

export function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code
}

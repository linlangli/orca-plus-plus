import { execFileSync } from 'node:child_process'
import { psLocaleEnvironment } from '../../../../shared/process-observation/tables/ps-locale-environment'

export type ProcessIdentity = {
  commandLine: string
  startedAtMs: number | null
}

function parsePsProcessIdentity(output: string, utc = false): ProcessIdentity {
  // BSD ps formats lstart as a fixed-width 24-character timestamp.
  const startedAtMs = Date.parse(output.slice(0, 24) + (utc ? ' UTC' : ''))
  return {
    commandLine: output.slice(24).trim(),
    startedAtMs: Number.isFinite(startedAtMs) ? startedAtMs : null
  }
}

export function getPsProcessIdentity(
  pid: number,
  options?: { utc?: boolean }
): ProcessIdentity | null {
  try {
    const output = execFileSync('ps', ['-p', String(pid), '-o', 'lstart=', '-o', 'command='], {
      encoding: 'utf8',
      timeout: 2_000,
      env: options?.utc ? { ...process.env, TZ: 'UTC', LC_ALL: 'C' } : psLocaleEnvironment()
    })
    return parsePsProcessIdentity(output, options?.utc)
  } catch {
    return null
  }
}

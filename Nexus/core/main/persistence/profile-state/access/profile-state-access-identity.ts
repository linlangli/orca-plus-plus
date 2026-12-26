import { readFileSync } from 'node:fs'
import { runProcessSync } from '../../../../packages/process-host/src/run-process'
import { parseLinuxBootTimeSeconds } from '../../../daemon/endpoint/identity/daemon-process-start-time'
import { loadWindowsNativeRegistry, WINDOWS_REG_SZ } from '../../../windows/windows-native-registry'
let machineIdentity: string | null | undefined

/** A boot change proves exit only when the record belongs to this machine. */
export function profileStateAccessMachineIdentity(): string | null {
  if (machineIdentity !== undefined) {
    return machineIdentity
  }
  machineIdentity = null
  try {
    if (process.platform === 'linux') {
      const value = readFileSync('/etc/machine-id', 'utf8').trim()
      machineIdentity = /^[a-f0-9]{32}$/.test(value) && !/^0+$/.test(value) ? value : null
    } else if (process.platform === 'win32') {
      const registry = loadWindowsNativeRegistry()
      const values = registry.getRegistryKey(registry.HK.LM, 'SOFTWARE\\Microsoft\\Cryptography')
      const entry = Object.entries(values ?? {}).find(
        ([name]) => name.toLowerCase() === 'machineguid'
      )?.[1]
      const value =
        entry?.type === WINDOWS_REG_SZ && typeof entry.value === 'string'
          ? entry.value.trim().toLowerCase()
          : ''
      machineIdentity =
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) &&
        value !== '00000000-0000-0000-0000-000000000000'
          ? `win32-machine-guid:${value}`
          : null
    } else if (process.platform === 'darwin') {
      // kern.hostuuid does not exist on macOS (#29259).
      const result = runProcessSync({
        program: '/usr/sbin/ioreg',
        args: ['-rd1', '-c', 'IOPlatformExpertDevice'],
        timeoutMs: 1_000,
        maxOutputBytes: 64 * 1024
      })
      machineIdentity = result.code === 0 ? parseDarwinPlatformUuid(result.stdout) : null
    }
  } catch {
    // Missing identity cannot prove ownership across reboot.
  }
  return machineIdentity
}

/** Match the lowercase UUID read by the SSH machine-home probe. */
export function parseDarwinPlatformUuid(ioregOutput: string): string | null {
  const value = /"IOPlatformUUID"\s*=\s*"([^"]*)"/u.exec(ioregOutput)?.[1]?.toLowerCase()
  return value &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value) &&
    !/^[0-]+$/u.test(value)
    ? value
    : null
}

/** Null where boot start is unknown, which keeps every record judged as before. */
export function currentLinuxBootStartedAtMs(): number | null {
  try {
    const seconds = parseLinuxBootTimeSeconds(readFileSync('/proc/stat', 'utf8'))
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null
  } catch {
    return null
  }
}

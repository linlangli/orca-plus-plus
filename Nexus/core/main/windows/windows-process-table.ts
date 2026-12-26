import { readFileSync } from 'node:fs'
import type { WindowsJobObjectApi } from './windows-job-object'
import { installSiblingRequire } from '../../shared/runtime/install-sibling-require'
import { ORCAD_WINDOWS_PROCESS_TREE_FILENAME } from '../../shared/remote-runtime/orcad-distribution/orcad-artifacts'

type NativeProcessInfo = {
  pid: number
  ppid: number
  name: string
  commandLine?: string
  creationTimeMs?: number
}

/** node-addon-api's default OnError hands the callback an Error (e.g. bad_alloc) instead of rows. */
type NativeProcessSnapshot = NativeProcessInfo[] | Error | undefined

type WindowsProcessTreeModule = Partial<WindowsJobObjectApi> & {
  ProcessDataFlag: {
    None: number
    CommandLine: number
    CreationTime?: number
  }
  /** Compiled addon capabilities; patched JS enums may sit above an older prebuilt binary. */
  supportedProcessDataFlags?: number
  getProcessCreationTime?: (pid: number) => number | undefined
  getAllProcesses: (callback: (processes: NativeProcessSnapshot) => void, flags?: number) => void
}

const requireNative = installSiblingRequire(__filename)

/** Bare relay addon has no queue; nativeReadGate must serialize it to prevent concurrent native snapshots. The npm wrapper adds its own coalescing queue. */
type WindowsProcessTreeAddon = {
  getProcessCreationTime?: (pid: number) => number | undefined
  getProcessList: (callback: (processes: NativeProcessSnapshot) => void, flags: number) => void
  supportedProcessDataFlags?: number
}

/** Raw addon flags; Memory stays off. CreationTime in this enum requests it but only supportedProcessDataFlags proves binary support. */
const PROCESS_DATA_FLAG = { None: 0, Memory: 1, CommandLine: 2, CreationTime: 4 } as const

/** Staged beside the orcad bundle by orcad-windows-process-tree.mjs. */
const RELAY_ADDON_FILENAME = `./${ORCAD_WINDOWS_PROCESS_TREE_FILENAME}`

/** The import whose absence tells the patched binary from the published prebuilt. */
const FLAGGED_ADDON_IMPORT = 'ReadProcessMemory'

/** Reject staged addons importing ReadProcessMemory: independently deployed old binaries can load yet restore EDR-flagged PEB reads. Match the build inspector without importing its node-gyp/child_process dependencies; fall back to CIM. */
function stagedRelayAddonIsUnpatched(): boolean {
  // Missing resolver denotes a test double; production resolves the binary it just loaded.
  const addonPath = requireNative.resolve?.(RELAY_ADDON_FILENAME)
  if (!addonPath) {
    return false
  }
  try {
    return readFileSync(addonPath).includes(FLAGGED_ADDON_IMPORT)
  } catch {
    return false
  }
}

let cachedModule: WindowsProcessTreeModule | null | undefined
let moduleLoader: () => WindowsProcessTreeModule | null = loadWindowsProcessTree

/** Present the bare addon through the same shape as the npm package. */
function adaptAddon(addon: WindowsProcessTreeAddon): WindowsProcessTreeModule {
  return {
    // The addon's other exports (its job functions) stay reachable through the adapter.
    ...addon,
    ProcessDataFlag: PROCESS_DATA_FLAG,
    supportedProcessDataFlags: addon.supportedProcessDataFlags,
    getProcessCreationTime: addon.getProcessCreationTime,
    getAllProcesses: (callback, flags) => addon.getProcessList(callback, flags ?? 0)
  }
}

/** Load the desktop npm package or staged bare relay addon. Both remain optional across platforms/older deployments; null selects CIM on Windows and remains unavailable elsewhere. */
function loadWindowsProcessTree(): WindowsProcessTreeModule | null {
  if (cachedModule !== undefined) {
    return cachedModule
  }
  if (process.platform !== 'win32') {
    cachedModule = null
    return cachedModule
  }
  try {
    const loaded: WindowsProcessTreeModule = requireNative('@vscode/windows-process-tree')
    cachedModule = loaded
    return cachedModule
  } catch {
    // Relays lack the npm package; try their staged addon.
  }
  try {
    const addon: WindowsProcessTreeAddon = requireNative(RELAY_ADDON_FILENAME)
    // Reject unusable shapes so an invalid addon can fall back to CIM.
    if (typeof addon?.getProcessList !== 'function') {
      /* v8 ignore next 2 */
      cachedModule = null
      return cachedModule
    }
    if (stagedRelayAddonIsUnpatched()) {
      console.warn(
        `[windows-process-table] the addon staged beside the relay bundle still imports ` +
          `${FLAGGED_ADDON_IMPORT}, so it was built from unpatched source and reads every ` +
          'process address space. Refusing it and falling back to the CIM scan; redeploy the ' +
          'relay so the staged addon is rebuilt.'
      )
      cachedModule = null
      return cachedModule
    }
    cachedModule = adaptAddon(addon)
  } catch {
    cachedModule = null
  }
  return cachedModule
}

/** Fresh identity for synchronous profile admission; opens one PID without taking a table snapshot. */
export function readWindowsProcessCreationTime(pid: number): number | null {
  if (process.platform !== 'win32' || !Number.isSafeInteger(pid) || pid <= 0 || pid > 0xffffffff) {
    return null
  }
  try {
    const value = moduleLoader()?.getProcessCreationTime?.(pid)
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

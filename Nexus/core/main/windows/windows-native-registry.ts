import { installSiblingRequire } from '../../shared/runtime/install-sibling-require'

export type WindowsNativeRegistryValue = {
  name?: unknown
  type?: unknown
  value?: unknown
}

export type WindowsNativeRegistryModule = {
  HK: { CU: number; LM: number }
  getRegistryKey: (
    root: number,
    path: string
  ) => Record<string, WindowsNativeRegistryValue | undefined> | null | undefined
}

export const WINDOWS_REG_SZ = 1

const requireFromMain = installSiblingRequire(__filename)

export function loadWindowsNativeRegistry(): WindowsNativeRegistryModule {
  // Non-Windows installs omit this optional dependency; resolve it only when called.
  return requireFromMain('./native/windows-registry')
}

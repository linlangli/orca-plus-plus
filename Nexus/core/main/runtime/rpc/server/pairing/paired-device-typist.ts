import type { DeviceOrcaAccount } from './device-entry'

export function sameOrcaAccount(
  left: DeviceOrcaAccount | null | undefined,
  right: DeviceOrcaAccount | null | undefined
): boolean {
  return left?.id === right?.id && left?.name === right?.name && left?.computer === right?.computer
}

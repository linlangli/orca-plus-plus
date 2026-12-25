import { DeviceRegistry } from '../../src/main/runtime/rpc/server/pairing/device-registry'
import {
  findTokenDevice,
  type DeviceEntry
} from '../../src/main/runtime/rpc/server/pairing/device-entry'
import { toAuthenticatedDevice } from '../../src/main/runtime/rpc/server/pairing/device-principal'
import { promoteExchangedTicket } from '../../src/main/runtime/rpc/server/pairing/pairing-ticket-exchange'
import type { E2EEAuthenticatedDevice } from '../../src/main/runtime/rpc/server/mobile-e2ee-authenticated-device'

const OFFER_TTL = 120_000

export type RemoteDevice = {
  name: string
  deviceId: string
  status: 'invited' | 'pending' | 'paired'
  code?: string
}

function expired(row: DeviceEntry): boolean {
  return row.ticket === true && Date.now() >= row.pairedAt + OFFER_TTL
}

export class DeviceAccess extends DeviceRegistry {
  issue(name = 'Nexus') {
    const expiredIds = this.listDevices()
      .filter(expired)
      .map((row) => row.deviceId)
    if (expiredIds.length) {
      this.removeDevices(new Set(expiredIds))
    }
    return this.addDevice(name, 'runtime', 'network', [], { offerTtlMs: OFFER_TTL })
  }

  describe(): RemoteDevice[] {
    return this.listDevices({ fresh: true })
      .filter((row) => !expired(row))
      .map((row) => {
        const code = (row.ticket ? row.exchangeTokenHash : row.tokenHash)?.slice(0, 12)
        return {
          name: row.name,
          deviceId: row.deviceId,
          status: row.ticket ? (row.exchangeTokenHash ? 'pending' : 'invited') : 'paired',
          ...(code ? { code } : {})
        }
      })
  }

  identify(token: string) {
    // Orca's validateToken would auto-promote a replacement before local consent.
    const device = findTokenDevice(this.listDevices(), token)
    if (!device || expired(device) || device.scope !== 'runtime' || device.exchangeTokenHash) {
      return null
    }
    return toAuthenticatedDevice(device, token)
  }

  current(device: E2EEAuthenticatedDevice) {
    const row = this.resolveAuthenticatedPrincipal(device)
    if (!row || expired(row) || row.exchangeTokenHash) {
      throw new Error('配对失效')
    }
    return row
  }

  requestAccess(device: E2EEAuthenticatedDevice, replacement: string) {
    if (!device.deviceToken || !this.current(device).ticket) {
      throw new Error('邀请已失效')
    }
    this.updateLastSeen(device.deviceId, undefined, 'v2')
    this.exchangePairingTicket(device.deviceId, device.deviceToken, replacement)
    return { deviceId: device.deviceId }
  }

  accept(id: string) {
    const pending = this.listDevices({ fresh: true }).find((row) => row.deviceId === id)
    if (!pending?.ticket || !pending.exchangeTokenHash || expired(pending)) {
      throw new Error('没有待确认的配对请求')
    }
    this.devices = this.save(
      this.devices.map((row) => (row === pending ? promoteExchangedTicket(row) : row)),
      { durable: true }
    )
    if (this.getDevice(id)?.tokenHash !== pending.exchangeTokenHash) {
      throw new Error('配对未生效')
    }
  }

  revoke(id: string) {
    if (!this.getDevice(id)) {
      throw new Error('没有此设备')
    }
    this.devices = this.save(
      this.devices.filter((row) => row.deviceId !== id),
      { durable: true }
    )
  }
}

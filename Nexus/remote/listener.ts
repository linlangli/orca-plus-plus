import { mkdirSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import type { WebSocket } from 'ws'
import { authenticateMobileE2EE } from '../../src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-auth-validation'
import { DesktopMobileE2EEV2Session } from '../../src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-v2-desktop-session'
import type { E2EEAuthenticatedDevice } from '../../src/main/runtime/rpc/server/mobile-e2ee-authenticated-device'
import { loadOrCreateE2EEKeypair } from '../../src/main/runtime/rpc/server/pairing/e2ee-keypair'
import { WebSocketTransport } from '../../src/main/runtime/rpc/transports/websocket/ws-transport'
import { ExchangePairingTicketParamsSchema } from '../../src/shared/remote-runtime/pairing/ticket-exchange-contract'
import { serializeRemoteRuntimePayload } from '../../src/shared/remote-runtime/remote-runtime-memory-limits'
import { parseRemoteRuntimeJsonText } from '../../src/shared/remote-runtime/requests/remote-runtime-request-frames'
import { encodeCredential, isLocalAddress, isTailnet } from './credential'
import { DeviceAccess } from './device-access'

type RemoteOptions = {
  root: string
  bind: string
  port: number
  consume?: (ticket: string) => boolean
  peerName?: (ip: string) => string | undefined
  dispatch: (deviceId: string, request: unknown) => Promise<unknown>
}

export async function startRemote({
  root,
  bind,
  port,
  peerName,
  consume,
  dispatch
}: RemoteOptions) {
  if (peerName ? !isTailnet(bind) : !isLocalAddress(bind)) {
    throw new Error('请指定本机的局域网或回环 IPv4 地址')
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('端口无效')
  }
  const dir = join(root, 'pairing')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stat = lstatSync(dir)
  if (!stat.isDirectory() || (process.platform !== 'win32' && (stat.mode & 0o077) !== 0)) {
    throw new Error('配对目录须为私有目录')
  }
  const registry = new DeviceAccess(dir)
  if (!registry.isReadable()) {
    throw new Error('无法读取已配对设备')
  }
  const keypair = loadOrCreateE2EEKeypair(dir)
  const transport = new WebSocketTransport({
    host: bind,
    port,
    requirePinnedPort: true,
    sourceGuard: {
      admit: peerName ? (ip) => !!ip && isTailnet(ip) && !!peerName(ip) : isLocalAddress
    }
  })

  const lastSeen = new Map<string, number>()
  const requests = new Map<string, { ip: string; expires: number }>()
  function offer(name = 'Nexus', ip?: string) {
    const { token, deviceId } = registry.issue(name)
    if (ip) {
      for (const [id, item] of requests) {
        if (item.expires < Date.now()) {
          requests.delete(id)
        }
      }
      requests.set(deviceId, { ip, expires: Date.now() + 120000 })
    }
    return encodeCredential({
      kind: 'offer',
      host: bind,
      port: transport.resolvedPort,
      key: keypair.publicKeyB64,
      deviceId,
      token
    })
  }
  const invitations = new Map<string, number>()
  type Channel = {
    session: DesktopMobileE2EEV2Session
    device?: E2EEAuthenticatedDevice
    timer: NodeJS.Timeout
    used?: boolean
  }
  const channels = new WeakMap<WebSocket, Channel>()

  async function execute(device: E2EEAuthenticatedDevice, plaintext: string) {
    const row = registry.current(device)
    const request = parseRemoteRuntimeJsonText(plaintext)
    const result = row.ticket
      ? registry.requestAccess(device, ExchangePairingTicketParamsSchema.parse(request).deviceToken)
      : await dispatch(row.deviceId, request)
    if (!row.ticket) {
      registry.current(device)
      lastSeen.set(device.deviceId, Date.now())
    }
    return serializeRemoteRuntimePayload({
      ok: true,
      result,
      persistent: !!peerName && !row.ticket
    })
  }

  function accept(message: string, reply: (s: string) => void, ws: WebSocket) {
    const state = channels.get(ws)
    if (peerName && !state) {
      const address = transport.peerAddressOf(ws)
      const name = address && peerName(address)
      if (!address || !name) {
        return ws.terminate()
      }
      if (message === 'nexus:discover') {
        return reply('nexus:1')
      }
      const check = /^nexus:(status|cancel):([a-f0-9-]{36})$/.exec(message)
      if (check) {
        const id = check[2]
        const item = requests.get(id)
        if (!item || item.ip !== address || item.expires < Date.now()) {
          return reply('unknown')
        }
        const row = registry.describe().find((device) => device.deviceId === id)
        if (check[1] === 'cancel' && row?.status === 'pending') {
          registry.revoke(id)
          return reply('cancelled')
        }
        return reply(row?.status ?? 'denied')
      }
      if (message.startsWith('nexus:invite:')) {
        const now = Date.now()
        for (const [ip, expiry] of invitations) {
          if (expiry <= now) {
            invitations.delete(ip)
          }
        }
        if (
          invitations.has(address) ||
          registry.describe().filter((r) => r.status !== 'paired').length >= 32
        ) {
          return ws.terminate()
        }
        if (!consume?.(message.slice('nexus:invite:'.length))) {
          return reply('expired')
        }
        invitations.set(address, now + 5000)
        return reply(offer(name, address))
      }
    }
    if (!state) {
      const session = DesktopMobileE2EEV2Session.create({
        hello: parseRemoteRuntimeJsonText(message),
        serverSecretKey: keypair.secretKey,
        expectedContext: { transport: 'direct' }
      })
      if (!session) {
        return ws.terminate()
      }
      const timer = setTimeout(() => ws.terminate(), 30_000)
      channels.set(ws, { session, timer })
      ws.once('close', () => clearTimeout(timer))
      return reply(JSON.stringify(session.ready))
    }
    const { session, device } = state
    const plaintext = session.openText(message)
    if (state.used || !plaintext) {
      return ws.terminate()
    }
    if (!device) {
      const auth = authenticateMobileE2EE({
        plaintext,
        v2Session: session,
        resolveDevice: (token) => registry.identify(token)
      })
      if (!auth.ok) {
        return ws.terminate()
      }
      transport.setClientId(ws, auth.device.deviceId)
      state.device = auth.device
      return reply(
        session.sealText(
          JSON.stringify({
            type: 'e2ee_authenticated',
            v: 2,
            transcriptHashB64: session.transcriptHashB64
          })
        )
      )
    }
    state.used = true
    void execute(device, plaintext)
      .catch(() => '{"ok":false}')
      .then((result) => {
        if (ws.readyState === ws.OPEN) {
          if (peerName) {
            state.used = false
            state.timer.refresh()
          }
          reply(session.sealText(result))
        }
      })
      .catch(() => ws.terminate())
  }

  transport.onMessage((message, reply, ws) => {
    if (
      ws.readyState !== ws.OPEN ||
      typeof message !== 'string' ||
      transport.peerSourceOf(ws).hasUpgradeOrigin
    ) {
      return ws.terminate()
    }
    try {
      accept(message, reply, ws)
    } catch {
      ws.terminate()
    }
  })

  await transport.start()

  return {
    port: transport.resolvedPort,
    offer: async () => offer(),
    devices: () => registry.describe(),
    online: (id: string) => Date.now() - (lastSeen.get(id) ?? 0) < 15000,
    async approve(deviceId: string) {
      registry.accept(deviceId)
      transport.terminateClientConnections(deviceId)
    },
    async revoke(deviceId: string) {
      registry.revoke(deviceId)
      lastSeen.delete(deviceId)
      transport.terminateClientConnections(deviceId)
    },
    close: () => transport.stop()
  }
}

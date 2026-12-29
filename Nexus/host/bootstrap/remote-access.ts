import { pairingLink } from '../../remote/pairing-link'
import { pairingOrigin, phoneOrigin, ServeSetup } from '../../remote/phone-serve'
import { startPhone } from '../../remote/phone-server'
import { privateDirectory } from './private-directory'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  networkVersion,
  confirmationCode,
  nexusPort,
  type AccessState,
  type NetworkControl
} from '../../protocol/tailnet'
import { tailnet } from '../../remote/tailscale'
import { startRemote } from '../../remote/listener'
import { DeviceAccess } from '../../remote/device-access'

export function remoteAccess(
  root: string,
  phoneDispatch: Parameters<typeof startPhone>[2],
  dispatch: Parameters<typeof startRemote>[0]['dispatch']
) {
  const marker = join(root, 'tailscale-enabled')
  const bind = process.env.NEXUS_BIND
  const phoneDir = join(root, 'phone-pairing')
  privateDirectory(phoneDir)
  const phones = new DeviceAccess(phoneDir)
  let phone: Awaited<ReturnType<typeof startPhone>> | undefined
  const link = pairingLink()
  let serveSetup: string | undefined
  let dns = ''
  let phoneError: string | undefined
  function phoneDevices() {
    return phones
      .describe()
      .filter((d) => d.status === 'paired' || (phone && d.status === 'pending'))
      .map((d) => ({ ...d, phone: true, online: phone?.online(d.deviceId) ?? false }))
  }
  function stopPhone() {
    phone?.close()
    phone = undefined
    serveSetup = undefined
    phoneError = undefined
    for (const row of phones.describe()) {
      if (row.status !== 'paired') {
        phones.revoke(row.deviceId)
      }
    }
  }
  async function ensurePhone() {
    if (phone) {
      return
    }
    try {
      phone = await startPhone(phoneOrigin(dns), phones, phoneDispatch, link.consume, () => {
        phone = undefined
        phoneError = 'Tailscale Serve 已断开，请检查连接。'
      })
      serveSetup = undefined
      phoneError = undefined
    } catch (reason) {
      serveSetup = reason instanceof ServeSetup ? reason.url : undefined
      phoneError =
        reason instanceof Error && reason.message.includes('Tailscale')
          ? reason.message
          : '无法启动手机连接，请检查 Tailscale Serve 配置。'
    }
  }
  let enabled = !bind && existsSync(marker)
  let current: Awaited<ReturnType<typeof startRemote>> | undefined
  let address: string | undefined
  let error: string | undefined
  let peers = new Map<string, string>()
  let timer: NodeJS.Timeout | undefined
  let queue = Promise.resolve()
  function serial<T>(run: () => Promise<T>) {
    const next = queue.then(run)
    queue = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }
  async function stop() {
    link.reset()
    stopPhone()
    const previous = current
    current = undefined
    address = undefined
    peers.clear()
    await previous?.close()
  }
  async function sync() {
    if (!enabled) {
      return
    }
    try {
      const network = await tailnet()
      if (address !== network.self.address || dns !== network.self.dns) {
        await stop()
      }
      dns = network.self.dns
      peers = new Map(network.peers.map((p) => [p.address, p.name]))
      if (!current) {
        current = await startRemote({
          root,
          bind: network.self.address,
          port: nexusPort,
          dispatch,
          consume: link.consume,
          peerName: (ip) => peers.get(ip)
        })
        address = network.self.address
      }
      error = undefined
      await ensurePhone()
    } catch (reason) {
      await stop()
      error =
        reason instanceof Error && reason.message.includes('Tailscale')
          ? reason.message
          : '无法开启访问，请检查 Tailscale 和端口 47821 是否可用。'
    }
  }
  function registry() {
    const dir = join(root, 'pairing')
    return existsSync(dir) ? new DeviceAccess(dir) : undefined
  }
  function state(): AccessState {
    const devices = current?.devices() ?? registry()?.describe() ?? []
    return {
      networkVersion,
      managed: !!bind,
      enabled,
      address,
      error,
      phoneError,
      serveSetup,
      invitation: enabled && address ? link.get(pairingOrigin(dns || address)) : undefined,
      devices: [
        ...devices
          .filter((d) => d.status === 'paired' || (current && d.status === 'pending'))
          .map((d) => ({ ...d, online: current?.online(d.deviceId) ?? false })),
        ...phoneDevices()
      ].map((row) => ({ ...row, code: row.status === 'pending' ? undefined : row.code }))
    }
  }
  return {
    phoneAllowed(id: string) {
      return !!phone && phoneDevices().some((row) => row.deviceId === id && row.status === 'paired')
    },
    get enabled() {
      return enabled
    },
    get current() {
      return current
    },
    async start() {
      if (bind) {
        current = await startRemote({
          root,
          bind,
          port: Number(process.env.NEXUS_PORT || 0),
          dispatch
        })
        address = bind
      } else {
        timer = setInterval(() => {
          if (enabled) {
            void serial(sync)
          }
        }, 15000)
        timer.unref()
        if (enabled) {
          void serial(sync)
        }
      }
    },
    close() {
      clearInterval(timer)
      return serial(stop)
    },
    control(action: NetworkControl) {
      return serial(async () => {
        if (action.kind === 'approve') {
          const device = phones.getDevice(action.deviceId) ? phoneDevices() : current?.devices()
          const request = device?.find(
            (row) => row.deviceId === action.deviceId && row.status === 'pending'
          )
          if (!request?.code) {
            throw new Error('配对请求已失效，请重新添加设备。')
          }
          if (confirmationCode(request.code) !== action.code) {
            throw new Error('配对码不正确，请输入远程设备显示的 6 位数字。')
          }
        }
        if (action.kind === 'toggle') {
          if (bind) {
            throw new Error('请先关闭命令行启动的监听服务')
          }
          if (action.enabled && !enabled) {
            writeFileSync(marker, '1', { mode: 0o600, flag: 'wx' })
          } else if (!action.enabled) {
            rmSync(marker, { force: true })
          }
          enabled = action.enabled
          error = undefined
          await (enabled ? sync() : stop())
        } else if (action.kind === 'refreshLink') {
          link.reset(action.minutes)
          if (enabled && address) {
            await ensurePhone()
          }
        } else if (
          (action.kind === 'approve' || action.kind === 'revoke') &&
          phones.getDevice(action.deviceId)
        ) {
          if (action.kind === 'approve') {
            if (!phone) {
              throw new Error('手机连接已断开')
            }
            phones.accept(action.deviceId)
          } else {
            phones.revoke(action.deviceId)
          }
        } else if (action.kind === 'approve') {
          if (!current) {
            throw new Error('请先开启远程访问')
          }
          await current.approve(action.deviceId)
        } else if (action.kind === 'revoke') {
          const access = current ?? registry()
          if (!access) {
            throw new Error('未找到设备')
          }
          await access.revoke(action.deviceId)
        }
        return state()
      })
    }
  }
}

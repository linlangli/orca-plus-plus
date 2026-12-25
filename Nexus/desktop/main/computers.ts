import { lstatSync, readFileSync } from 'node:fs'
import { WebSocket } from 'ws'
import { peerFile, peers } from '../../client/peers'
import { peerName } from '../../protocol/peers'
import { nexusPort, type Computer } from '../../protocol/tailnet'
import { decodeCredential, isTailnet } from '../../remote/credential'
import { tailnet } from '../../remote/tailscale'

function probe(
  address: string,
  request: 'discover' | 'invite' | `status:${string}` | `cancel:${string}`
): Promise<string> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${address}:${nexusPort}`, {
      perMessageDeflate: false,
      maxPayload: 1024,
      handshakeTimeout: 2500
    })
    const timeout = setTimeout(() => ws.terminate(), 3000)
    ws.once('open', () => ws.send(`nexus:${request}`))
    ws.once('error', () => ws.terminate())
    ws.once('close', () => {
      clearTimeout(timeout)
      reject(new Error('连接失败，请确认对方已允许远程访问，稍后重试。'))
    })
    ws.once('message', (data, binary) => {
      if (!binary) {
        resolve(data.toString())
      }
      ws.terminate()
    })
  })
}
function saved(alias: string) {
  const path = peerFile(alias)
  if (!lstatSync(path).isFile()) {
    throw new Error('设备凭据无效')
  }
  return decodeCredential(readFileSync(path, 'utf8'), 'connection').host
}
export async function computer(alias: string): Promise<Computer | null> {
  if (!alias) {
    return (await tailnet()).self
  }
  const address = saved(alias)
  if (!isTailnet(address)) {
    return null
  }
  const network = await tailnet().catch(() => null)
  return (
    network?.peers.find((p) => p.address === address) ?? {
      address,
      name: alias,
      os: '',
      dns: '',
      online: false,
      path: '路径未知'
    }
  )
}
async function candidates() {
  const network = await tailnet()
  const connected = new Set(
    peers().flatMap((name) => {
      try {
        return [saved(name)]
      } catch {
        return []
      }
    })
  )
  return network.peers.filter(
    (p) => !connected.has(p.address) && !['android', 'ios', 'tvos'].includes(p.os.toLowerCase())
  )
}
export async function discover() {
  const queue = (await candidates()).filter((p) => p.online)
  const found: Computer[] = []
  const deadline = Date.now() + 6000
  async function work() {
    while (queue.length && Date.now() < deadline) {
      const next = queue.shift()
      if (next && (await probe(next.address, 'discover').catch(() => null)) === 'nexus:1') {
        found.push(next)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(queue.length, 12) }, work))
  return found.sort((a, b) => a.name.localeCompare(b.name))
}
export async function invite(address: string) {
  const target = address.toLowerCase().replace(/\.$/, '')
  const matches = (await candidates()).filter((p) =>
    [p.name, p.dns, p.address].some((value) => value && value.toLowerCase() === target)
  )
  if (matches.length !== 1) {
    throw new Error('请确认设备在同一 Tailscale 网络中、尚未添加，并使用完整名称或地址。')
  }
  const peer = matches[0]
  const offer = await probe(peer.address, 'invite')
  const parsed = decodeCredential(offer, 'offer')
  if (parsed.host !== peer.address || parsed.port !== nexusPort) {
    throw new Error('邀请与目标设备不匹配')
  }
  const base = peerName.safeParse(peer.name.slice(0, 40)).data ?? 'Nexus'
  const names = new Set(peers().map((alias) => alias.normalize().toLowerCase()))
  let name = base
  for (let i = 2; names.has(name.normalize().toLowerCase()); i++) {
    name = `${base} ${i}`
  }
  return { name, offer, kind: 'pair' as const }
}

export async function pairingStatus(credential: string, action: 'status' | 'cancel') {
  const target = decodeCredential(credential, 'connection')
  return probe(target.host, `${action}:${target.deviceId}`).catch(() => 'unknown')
}

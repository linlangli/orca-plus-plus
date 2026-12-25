import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { runProcess } from '@orca/process-host'
import { z } from 'zod'
import { isTailnet } from './credential'
import type { Computer } from '../protocol/tailnet'

const node = z.object({
  HostName: z.string(),
  DNSName: z.string(),
  OS: z.string(),
  Online: z.boolean(),
  TailscaleIPs: z.array(z.string()).nullish(),
  CurAddr: z.string().nullish(),
  Relay: z.string().nullish(),
  Active: z.boolean().optional(),
  PeerRelay: z.string().nullish()
})
const status = z.object({
  BackendState: z.string(),
  Self: node.nullish(),
  Peer: z.record(z.string(), node).nullish()
})
function computer(value: z.infer<typeof node>): Computer {
  const address = value.TailscaleIPs?.find(isTailnet) ?? ''
  const dns = value.DNSName.replace(/\.$/, '')
  let path = '路径未知'
  if (value.Active) {
    if (value.CurAddr) {
      path = 'P2P 直连'
    } else if (value.PeerRelay || value.Relay) {
      path = 'Tailscale 中继'
    }
  }
  return {
    name: dns.split('.')[0] || value.HostName || address,
    address,
    dns,
    os: value.OS,
    path,
    online: value.Online
  }
}
function executable() {
  const paths =
    process.platform === 'darwin'
      ? [
          '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
          '/opt/homebrew/bin/tailscale',
          '/usr/local/bin/tailscale'
        ]
      : process.platform === 'win32'
        ? [join(process.env.ProgramFiles || 'C:\\Program Files', 'Tailscale', 'tailscale.exe')]
        : ['/usr/bin/tailscale', '/usr/local/bin/tailscale']
  return paths.find((path) => existsSync(path)) ?? 'tailscale'
}
export async function tailnet() {
  const result = await runProcess({
    program: executable(),
    args: ['status', '--json'],
    timeoutMs: 5000,
    maxOutputBytes: 8 * 1024 * 1024
  }).catch(() => null)
  if (!result || result.code !== 0 || result.outputTruncated) {
    throw new Error('无法读取 Tailscale，请安装并打开 Tailscale，确认已登录。')
  }
  const state = status.parse(JSON.parse(result.stdout))
  if (state.BackendState !== 'Running' || !state.Self) {
    throw new Error('请先连接 Tailscale，再重试。')
  }
  const self = computer(state.Self)
  if (!self.address) {
    throw new Error('未获取到 Tailscale IPv4 地址')
  }
  const peers = Object.values(state.Peer ?? {})
    .map(computer)
    .filter((p) => p.address && p.address !== self.address)
  return { self, peers }
}

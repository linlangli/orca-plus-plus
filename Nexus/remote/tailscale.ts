import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { runProcess } from '../core/packages/process-host/src/run-process'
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
const backend = z.object({ BackendState: z.string() })
const status = z.object({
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
export function tailscaleExecutable() {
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
    program: tailscaleExecutable(),
    args: ['status', '--json'],
    // The macOS app binary defaults to GUI mode when launched outside a shell.
    env: process.platform === 'darwin' ? { ...process.env, TAILSCALE_BE_CLI: '1' } : undefined,
    timeoutMs: 5000,
    maxOutputBytes: 8 * 1024 * 1024
  }).catch((reason: unknown) => {
    if (reason instanceof Error && 'code' in reason && reason.code === 'ENOENT') {
      throw new Error('未找到 Tailscale，请安装 Tailscale 或启用其命令行工具。')
    }
    throw new Error('无法启动 Tailscale 命令行工具，请检查执行权限。')
  })
  if (result.timedOut) {
    throw new Error('读取 Tailscale 状态超时，请稍后重试。')
  }
  if (result.outputTruncated) {
    throw new Error('Tailscale 返回的设备列表过大，无法完整读取。')
  }
  const raw = parseStatus(result.stdout)
  const mode = backend.safeParse(raw).data?.BackendState
  if (mode === 'NeedsLogin') {
    throw new Error('请先登录 Tailscale，再重试。')
  }
  if (mode === 'NeedsMachineAuth') {
    throw new Error('这台电脑尚未获准加入 Tailscale 网络，请联系管理员批准。')
  }
  if (mode && mode !== 'Running') {
    throw new Error('请先连接 Tailscale，再重试。')
  }
  if (result.code !== 0) {
    throw new Error('无法连接 Tailscale 后台服务，请打开 Tailscale 后重试。')
  }
  const state = status.safeParse(raw).data
  if (!mode || !state?.Self) {
    throw new Error('无法识别 Tailscale 返回的状态，请检查客户端版本。')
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

function parseStatus(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

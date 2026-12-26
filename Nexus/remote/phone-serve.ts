import { runProcess, spawnProcess } from '../core/packages/process-host/src/run-process'
import { tailscaleExecutable } from './tailscale'

export class ServeSetup extends Error {
  constructor(readonly url: string) {
    super('等待 Tailscale 授权。')
  }
}
const port = 8443
export function pairingOrigin(host: string) {
  return `https://${host}:${port}`
}
export function phoneOrigin(dns: string) {
  if (!/^[a-z0-9-]+\.[a-z0-9.-]+\.ts\.net$/i.test(dns)) {
    throw new Error('请在 Tailscale 启用 MagicDNS 和 HTTPS。')
  }
  return pairingOrigin(dns)
}

export async function servePhone(origin: string, target: string, disconnected: () => void) {
  const options = {
    program: tailscaleExecutable(),
    env: { ...process.env, TAILSCALE_BE_CLI: '1' }
  }
  const result = await runProcess({
    ...options,
    args: ['serve', 'status', '--json'],
    timeoutMs: 2500,
    maxOutputBytes: 512000
  })
  if (result.code !== 0 || result.outputTruncated || result.timedOut) {
    throw new Error('无法检查 Tailscale Serve，请检查客户端权限。')
  }
  const config: unknown = JSON.parse(result.stdout)
  if (new RegExp(`"(?:[^"]*:)?${port}"\\s*:`).test(JSON.stringify(config))) {
    throw new Error('Tailscale Serve 的 8443 端口已被占用，请检查现有配置。')
  }
  // Foreground Serve owns only this route and removes it when its process exits.
  const child = spawnProcess({
    ...options,
    args: ['serve', `--https=${port}`, target],
    stdio: 'pipe'
  })
  child.stdin?.end()
  return new Promise<() => void>((resolve, reject) => {
    let ready = false
    let stopped = false
    let output = ''
    function stop() {
      stopped = true
      clearTimeout(timer)
      if (child.exitCode === null) {
        child.kill()
      }
    }
    function fail() {
      if (stopped) {
        return
      }
      stop()
      if (ready) {
        disconnected()
      } else {
        reject(new Error('无法启动 Tailscale Serve，请确认已启用 HTTPS、Serve 和本机配置权限。'))
      }
    }
    const timer = setTimeout(fail, 5000)
    child.once('error', fail)
    child.once('exit', fail)
    function check(chunk: Buffer) {
      output = (output + chunk.toString()).slice(-4096)
      const setup = output.match(
        /https:\/\/login\.tailscale\.com\/f\/serve\?node=[a-zA-Z0-9_-]+(?=\s)/
      )?.[0]
      if (!ready && !stopped && setup) {
        stop()
        reject(new ServeSetup(setup))
        return
      }
      if (
        !ready &&
        !stopped &&
        output.includes('Available within your tailnet:') &&
        output.includes(origin) &&
        output.includes(target)
      ) {
        ready = true
        clearTimeout(timer)
        resolve(stop)
      }
    }
    child.stdout?.on('data', check)
    child.stderr?.on('data', check)
  })
}

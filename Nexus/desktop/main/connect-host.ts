import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { home, local, localEndpoint } from '../../client/local'
import type { Command } from '../../protocol'
import { setTimeout as delay } from 'node:timers/promises'
import { spawnProcess } from '../../core/packages/process-host/src/run-process'
import { upgradeIdle } from './idle-upgrade'
export async function connectHost() {
  let retryAt = 0
  async function upgrade(target: ReturnType<typeof localEndpoint>) {
    const result = await upgradeIdle(target).catch(() => 'current')
    retryAt = result === 'later' ? Date.now() + 30000 : 0
    return result === 'restart'
  }
  async function connect(target = localEndpoint()) {
    await local({ method: 'snapshot', after: Number.MAX_SAFE_INTEGER }, target)
    return {
      hostId: target.hostId,
      call: async (command: Command) => {
        if (command.method === 'snapshot' && retryAt && Date.now() >= retryAt) {
          retryAt = 0
          if (await upgrade(target)) {
            throw new Error('后台已更新，正在重新连接')
          }
        }
        return local(command, target)
      }
    }
  }
  try {
    const target = localEndpoint()
    const client = await connect(target)
    if (await upgrade(target)) {
      return await connectHost()
    }
    return client
  } catch {
    const runtime = join(
      __dirname,
      '../runtime',
      process.platform === 'win32' ? 'node.exe' : 'node'
    )
    const program = existsSync(runtime) ? runtime : process.env.npm_node_execpath
    if (!program) {
      throw new Error('请先运行 pnpm --filter nexus package:host')
    }
    const child = spawnProcess({
      program,
      args: [join(__dirname, '../host.mjs')],
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, NEXUS_HOME: home, NEXUS_AUTO_STARTED: '1' }
    })
    let failure: Error | undefined
    child.once('error', (error) => {
      failure = error
    })
    child.unref()
    const deadline = Date.now() + 10000
    while (Date.now() < deadline) {
      await delay(100)
      if (failure) {
        throw failure
      }
      try {
        return await connect()
      } catch {
        continue
      }
    }
    throw new Error('无法连接 Nexus Host，请检查主机进程和数据目录')
  }
}

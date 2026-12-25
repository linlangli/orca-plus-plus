import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { home, local, localEndpoint } from '../../client/local'
import type { Command } from '../../protocol'
import { setTimeout as delay } from 'node:timers/promises'
import { spawnProcess } from '@orca/process-host'
export async function connectHost() {
  async function connect() {
    const target = localEndpoint()
    await local({ method: 'snapshot', after: Number.MAX_SAFE_INTEGER }, target)
    return { hostId: target.hostId, call: (command: Command) => local(command, target) }
  }
  try {
    return await connect()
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

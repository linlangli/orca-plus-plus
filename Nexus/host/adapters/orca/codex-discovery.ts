import { realpathSync } from 'node:fs'
import { listCodexModelPages } from './codex-catalog.mjs'
import { startCodexServer } from './codex-stdio'
import { modelId } from '../../../protocol/profiles'
import { effort } from '../../../protocol/routing'

export async function discoverCodex(directory: string) {
  const home = realpathSync.native(directory)
  const rpc = startCodexServer(home, () => {})
  const request = (method: string, params: Record<string, unknown>) =>
    new Promise<Record<string, unknown>>((resolve, reject) =>
      rpc.request(method, params, resolve, reject)
    )
  const timer = setTimeout(() => rpc.settle(new Error('读取模型超时，请重试')), 7500)
  async function load() {
    const info = await request('initialize', {
      clientInfo: { name: 'nexus_desktop', version: '1' }
    })
    if (info.codexHome !== home) {
      throw new Error('Codex 账户目录不匹配')
    }
    rpc.send({ method: 'initialized' })
    const result = await listCodexModelPages((params) => request('model/list', params))
    const models = result.models
      .filter((m) => modelId.safeParse(m.id).success)
      .map((m) => ({
        id: m.id,
        levels: m.efforts.flatMap((e) => {
          const v = effort.safeParse(e.value)
          return v.success ? [v.data] : []
        })
      }))
    if (!result.complete || !models.length) {
      throw new Error('模型列表不完整，已保留现有模型')
    }
    return models
  }
  try {
    return await Promise.race([
      load(),
      rpc.done.then(() => {
        throw new Error('Codex 连接已关闭')
      })
    ])
  } finally {
    clearTimeout(timer)
    rpc.settle()
    await rpc.close()
  }
}

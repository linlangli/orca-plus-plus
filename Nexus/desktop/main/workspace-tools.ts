import { replyImageRequest, replyImageResult } from '../../protocol/images'
import type { BrowserWindow } from 'electron'
import { snapshotSchema, type Command } from '../../protocol'
import { terminals } from './terminals'
export function workspaceTools(
  win: BrowserWindow,
  connection: (name: unknown) => Promise<{ hostId: string }>,
  request: (name: unknown, command: Command) => Promise<unknown>
) {
  async function snapshotFor(name: unknown, after?: unknown, expected?: unknown, known?: unknown) {
    const { hostId } = await connection(name)
    const result = await request(name, {
      method: 'snapshot',
      known: expected === hostId && typeof known === 'string' ? known : undefined,
      after: expected === hostId && typeof after === 'number' ? after : 0
    })
    if (result === null && known) {
      return null
    }
    const parsed = snapshotSchema.safeParse(result)
    if (!parsed.success) {
      throw new Error('主机数据不兼容，请确认两端版本一致并重启 Nexus 执行主机')
    }
    const snapshot = parsed.data
    if (snapshot.hostId !== hostId) {
      throw new Error('主机标识不匹配')
    }
    return snapshot
  }

  const terminal = terminals(win, async (id) => {
    const data = await snapshotFor('', Number.MAX_SAFE_INTEGER, (await connection('')).hostId)
    const folder = data?.workspaces.find((w) => w.id === id && w.kind === 'folder')
    if (!folder) {
      throw new Error('仅可在本机项目目录启动终端')
    }
    return folder.path
  })
  async function replyImage(name: unknown, workspaceId: unknown, path: unknown) {
    const command = replyImageRequest.parse({ method: 'replyImage', workspaceId, path })
    return replyImageResult.parse(await request(name, command))
  }
  return { snapshotFor, terminal, replyImage }
}

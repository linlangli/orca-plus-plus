import { readReplyImage } from '../domains/reply-image'
import type { Command } from '../../protocol'
import type { Journal } from '../storage/journal'
import { inspectFiles } from '../domains/files'
import { folder } from '../domains/runs'

export async function inspectWorkspaceFiles(
  journal: Journal,
  command: Extract<Command, { method: 'files' | 'replyImage' }>,
  device?: string
) {
  const { workspaceId } = command
  if (device !== undefined) {
    journal.projects.authorize(workspaceId)
  }
  const path = journal.fileRoot(workspaceId)
  if (folder(path) !== path) {
    throw new Error('工作目录已改变，请核对后重新打开')
  }
  const result =
    command.method === 'replyImage'
      ? await readReplyImage(path, command.path, device === undefined)
      : await inspectFiles(path, command.query)
  if (device !== undefined) {
    journal.projects.authorize(workspaceId)
  }
  return result
}

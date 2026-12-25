import type { FileQuery } from '../../protocol/files'
import type { Journal } from '../storage/journal'
import { inspectFiles } from '../domains/files'
import { folder } from '../domains/runs'

export async function inspectWorkspaceFiles(
  journal: Journal,
  workspaceId: string,
  query: FileQuery,
  device?: string
) {
  if (device) {
    journal.projects.authorize(workspaceId)
  }
  const path = journal.fileRoot(workspaceId)
  if (folder(path) !== path) {
    throw new Error('工作目录已改变，请核对后重新打开')
  }
  const result = await inspectFiles(path, query)
  if (device) {
    journal.projects.authorize(workspaceId)
  }
  return result
}

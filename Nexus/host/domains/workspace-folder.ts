import { realpathSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
export function folder(path: string) {
  if (!isAbsolute(path)) {
    throw new Error('请选择绝对路径')
  }
  const root = realpathSync.native(path)
  if (!statSync(root).isDirectory()) {
    throw new Error('请选择目录')
  }
  return root
}

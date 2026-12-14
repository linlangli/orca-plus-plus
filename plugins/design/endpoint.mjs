import { join } from 'node:path'
import { createHash } from 'node:crypto'
export function endpoint(key) {
  const name = `orca-design-${createHash('sha256').update(key).digest('hex').slice(0, 24)}`
  return process.platform === 'win32' ? `${String.raw`\\.\pipe`}\\${name}` : join('/tmp', name)
}

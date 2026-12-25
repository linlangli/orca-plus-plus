import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { version, type Command } from '../protocol'
import { callRemote, remoteSession } from '../remote/client'
import { home, resultOf } from './local'
import { restrictWindowsPathSync } from '../../src/shared/secure-storage/secure-path-windows-acl'

import { peerName } from '../protocol/peers'
function valid(name: string) {
  return name.trim() === name && peerName.safeParse(name).success
}
const dir = join(home, 'peers')
export function peers() {
  if (!existsSync(dir)) {
    return []
  }
  return readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.peer'))
    .map((f) => f.name.slice(0, -5))
    .filter(valid)
}
export function peerFile(name: string) {
  if (!valid(name)) {
    throw new Error('请使用中文、字母、数字、空格、短横线或下划线命名设备')
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stat = lstatSync(dir)
  if (
    !stat.isDirectory() ||
    (process.platform === 'win32'
      ? !restrictWindowsPathSync(dir, true)
      : (stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.())
  ) {
    throw new Error('设备凭据目录须为私有目录')
  }
  return join(dir, `${name}.peer`)
}
export async function connectPeer(name: string, persistent = false) {
  const file = peerFile(name)
  if (!lstatSync(file).isFile()) {
    throw new Error('设备凭据无效')
  }
  return connectCredential(readFileSync(file, 'utf8'), persistent)
}
export async function connectCredential(connection: string, persistent = false) {
  const session = persistent
    ? remoteSession(connection)
    : { call: (request: unknown) => callRemote(connection, request), close: () => {} }
  try {
    const hostId = z.uuid().parse(resultOf(await session.call({ method: 'hello', version })))
    return {
      hostId,
      close: session.close,
      call: async (command: Command) => resultOf(await session.call({ hostId, version, command }))
    }
  } catch (error) {
    session.close()
    throw error
  }
}

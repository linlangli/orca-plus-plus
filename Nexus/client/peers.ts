import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { version, type Command } from '../protocol'
import { callRemote } from '../remote/client'
import { home, resultOf } from './local'
import { restrictWindowsPathSync } from '../../src/shared/secure-storage/secure-path-windows-acl'

const namePattern = /^[a-zA-Z0-9_-]{1,48}$/
const dir = join(home, 'peers')
export function peers() {
  if (!existsSync(dir)) {
    return []
  }
  return readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.peer'))
    .map((f) => f.name.slice(0, -5))
    .filter((name) => namePattern.test(name))
}
export function peerFile(name: string) {
  if (!namePattern.test(name)) {
    throw new Error('请为设备设置简短英文别名')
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
export async function connectPeer(name: string) {
  const connection = readFileSync(peerFile(name), 'utf8')
  const hostId = z
    .uuid()
    .parse(resultOf(await callRemote(connection, { method: 'hello', version })))
  return {
    hostId,
    call: async (command: Command) =>
      resultOf(await callRemote(connection, { hostId, version, command }))
  }
}

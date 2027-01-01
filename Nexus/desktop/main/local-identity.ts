import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { linkSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { home } from '../../client/local'
import { details, identityAction, type Identity } from '../../protocol/identity'

const file = join(home, 'identity.json')
const record = details.extend({
  avatar: details.shape.avatar.or(z.enum(['🌱', '🪐', '🐋', '🌙', '🐈']).transform(() => '')),
  version: z.literal(1),
  uid: z.string().regex(/^[\w-]{16}$/),
  salt: z.hex().length(32),
  hash: z.hex().length(64)
})
type RecordV1 = z.infer<typeof record>

function read() {
  try {
    return record.parse(JSON.parse(readFileSync(file, 'utf8')))
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw new Error('无法读取本机 Nexus 资料，请检查数据文件或恢复备份。')
  }
}

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      Buffer.from(salt, 'hex'),
      32,
      { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key))
    )
  })
}

async function credentials(password: string) {
  const salt = randomBytes(16).toString('hex')
  return { salt, hash: (await derive(password, salt)).toString('hex') }
}

function save(value: RecordV1, create: boolean) {
  const temp = `${file}.${randomBytes(12).toString('hex')}`
  try {
    writeFileSync(temp, JSON.stringify(record.parse(value)), {
      flag: 'wx',
      mode: 0o600,
      flush: true
    })
    if (create) {
      linkSync(temp, file)
    } else {
      renameSync(temp, file)
    }
  } finally {
    rmSync(temp, { force: true })
  }
}

let busy = false
export async function localIdentity(input: unknown): Promise<Identity | null> {
  const parsed = identityAction.safeParse(input)
  if (!parsed.success) {
    throw new Error('请检查用户名和密码格式。')
  }
  const action = parsed.data
  if (busy) {
    throw new Error('正在保存个人资料，请稍后重试。')
  }
  busy = true
  try {
    let user = read()
    if (action.kind === 'create') {
      if (user) {
        throw new Error('本机已有 Nexus 账户，请重新打开应用。')
      }
      user = {
        version: 1,
        uid: randomBytes(12).toString('base64url'),
        name: action.name,
        avatar: action.avatar,
        ...(await credentials(action.password))
      }
    } else if (action.kind !== 'read') {
      if (!user) {
        throw new Error('未找到 Nexus 账户，请重新打开应用。')
      }
      if (action.kind === 'edit') {
        user = { ...user, name: action.name, avatar: action.avatar }
      } else {
        if (
          !timingSafeEqual(await derive(action.current, user.salt), Buffer.from(user.hash, 'hex'))
        ) {
          throw new Error('当前密码不正确。')
        }
        user = { ...user, ...(await credentials(action.password)) }
      }
    }
    if (!user) {
      return null
    }
    if (action.kind !== 'read') {
      save(user, action.kind === 'create')
    }
    const { uid, name, avatar } = user
    return { uid, name, avatar }
  } finally {
    busy = false
  }
}

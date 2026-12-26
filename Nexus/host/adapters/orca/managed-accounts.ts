import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { getActiveProfileStateLocation } from '../../../../src/main/persistence/profile-state/offline-access/profile-state-active-location'
import { assertOwnedHostCodexManagedHomePath } from '../../../../src/main/codex-accounts/managed-homes/host-codex-managed-home-ownership'
import {
  codexAuthMatchesManagedAccount,
  readCodexAuthIdentity
} from '../../../../src/main/codex-accounts/credentials/codex-auth-identity'

const account = z.object({
  id: z.uuid(),
  email: z.string().trim().min(1),
  managedHomePath: z.string(),
  managedHomeRuntime: z.literal('host').optional(),
  providerAccountId: z.string().nullish(),
  workspaceAccountId: z.string().nullish(),
  createdAt: z.number(),
  updatedAt: z.number(),
  lastAuthenticatedAt: z.number()
})
const token = z.string().min(1)
const login = z.object({
  auth_mode: z.literal('chatgpt').optional(),
  tokens: z.object({
    id_token: token,
    access_token: token,
    refresh_token: token,
    account_id: token.optional()
  }),
  last_refresh: z.string().optional()
})

function storage() {
  const home = homedir()
  const base =
    process.platform === 'darwin'
      ? join(home, 'Library', 'Application Support')
      : process.platform === 'win32'
        ? process.env.APPDATA || join(home, 'AppData', 'Roaming')
        : process.env.XDG_CONFIG_HOME || join(home, '.config')
  return [join(base, 'orca-dev-local', 'stable'), join(base, 'orca'), join(base, 'Orca')].find(
    (path) => existsSync(join(path, 'orca-profile-index.json'))
  )
}

function records(root: string): unknown[] {
  const location = getActiveProfileStateLocation(root)
  if (!location) {
    throw new Error('缺少配置')
  }
  const db = new DatabaseSync(location.databaseFile, { readOnly: true })
  try {
    const row = db
      .prepare(
        "SELECT json_extract(payload, '$.codexManagedAccounts') AS accounts FROM profile_state_documents WHERE domain='settings'"
      )
      .get()
    if (!row) {
      throw new Error('缺少设置')
    }
    return z.array(z.unknown()).parse(JSON.parse(String(row.accounts ?? '[]')))
  } finally {
    db.close()
  }
}

function readLogin(root: string, raw: unknown) {
  const entry = account.parse(raw)
  const managedAccountsRoot = join(root, 'codex-accounts')
  const candidatePath = join(managedAccountsRoot, entry.id, 'home')
  if (
    entry.managedHomePath !== candidatePath ||
    realpathSync(candidatePath) !== join(realpathSync(root), 'codex-accounts', entry.id, 'home')
  ) {
    throw new Error('账户目录不匹配')
  }
  const dir = assertOwnedHostCodexManagedHomePath({
    candidatePath,
    managedAccountsRoot,
    expectedAccountId: entry.id,
    systemCodexHomePath: join(homedir(), '.codex')
  })
  const file = join(dir, 'auth.json')
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.size > 1024 * 1024) {
    throw new Error('登录文件无效')
  }
  const auth = JSON.stringify(login.parse(JSON.parse(readFileSync(file, 'utf8'))))
  const identity = readCodexAuthIdentity(auth)
  if (
    !identity?.email ||
    identity.email.toLowerCase() !== entry.email.toLowerCase() ||
    !codexAuthMatchesManagedAccount(auth, entry, null)
  ) {
    throw new Error('登录身份不匹配')
  }
  return { auth, name: identity.email }
}

export function orcaAccounts() {
  const root = storage()
  if (!root) {
    throw new Error('未找到本机 Orca，请先在 Orca 中添加 Codex 账户。')
  }
  let entries: unknown[]
  try {
    entries = records(root)
  } catch {
    throw new Error('无法读取 Orca 当前配置，请打开 Orca 后重试。')
  }
  if (!entries.length) {
    throw new Error('Orca 当前配置中没有托管的 Codex 账户。')
  }
  const accounts = entries.flatMap((entry) => {
    try {
      return [readLogin(root, entry)]
    } catch {
      return []
    }
  })
  return { accounts, skipped: entries.length - accounts.length }
}

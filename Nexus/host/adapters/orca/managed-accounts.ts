import { storage } from './storage-location'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { getActiveProfileStateLocation } from '../../../core/main/persistence/profile-state/offline-access/profile-state-active-location'
import { assertOwnedHostCodexManagedHomePath } from '../../../core/main/codex-accounts/managed-homes/host-codex-managed-home-ownership'
import {
  codexAuthMatchesManagedAccount,
  codexAuthIsFresher,
  codexAuthMatchesSystemDefaultIdentity,
  readCodexAuthIdentity
} from '../../../core/main/codex-accounts/credentials/codex-auth-identity'

const account = z.object({
  id: z.uuid(),
  email: z.string().trim().min(1),
  displayName: z.string().nullish(),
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

function readChatGPT(dir: string) {
  const file = join(dir, 'auth.json')
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.size > 1024 * 1024) {
    throw new Error('登录文件无效')
  }
  const auth = JSON.stringify(login.parse(JSON.parse(readFileSync(file, 'utf8'))))
  const identity = readCodexAuthIdentity(auth)
  if (
    !identity?.email ||
    !z.email().safeParse(identity.email).success ||
    !(identity.providerAccountId || identity.workspaceAccountId)
  ) {
    throw new Error('无法核对 ChatGPT 账户和工作区')
  }
  return { auth, email: identity.email }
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
  const { auth, email } = readChatGPT(dir)
  if (
    email.toLowerCase() !== entry.email.toLowerCase() ||
    !codexAuthMatchesManagedAccount(auth, entry, null)
  ) {
    throw new Error('登录身份不匹配')
  }
  const nickname = entry.displayName?.trim()
  return {
    auth,
    name:
      nickname && Array.from(nickname).every((c) => c.charCodeAt(0) >= 32)
        ? nickname
        : email.split('@')[0]
  }
}

export function orcaAccounts() {
  const root = storage()
  const accounts: { auth: string; name: string }[] = []
  let skipped = 0
  if (root) {
    try {
      for (const entry of records(root)) {
        try {
          accounts.push(readLogin(root, entry))
        } catch {
          skipped++
        }
      }
    } catch {
      skipped++
    }
  }

  const dir = join(homedir(), '.codex')
  let duplicates = 0
  if (existsSync(join(dir, 'auth.json'))) {
    try {
      if (!lstatSync(dir).isDirectory()) {
        throw new Error('系统 Codex 目录无效')
      }
      const { auth, email } = readChatGPT(dir)
      const managed = accounts.find((item) =>
        codexAuthMatchesSystemDefaultIdentity(item.auth, auth)
      )
      if (managed) {
        duplicates++
        if (codexAuthIsFresher(auth, managed.auth)) {
          managed.auth = auth
        }
      } else {
        accounts.push({ name: email.split('@')[0], auth })
      }
    } catch {
      skipped++
    }
  }
  if (!accounts.length && !skipped) {
    throw new Error('未找到 Orca 托管或系统默认的 ChatGPT 登录。')
  }
  return { accounts, skipped, duplicates }
}

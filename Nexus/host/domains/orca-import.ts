import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { profileInfo, type ProfileInfo } from '../../protocol/profiles'
import type { Profiles, AccountClient } from './profiles'
import { Account } from './account'
import {
  readCodexAuthIdentity,
  codexAuthIsFresher,
  codexAuthMatchesSystemDefaultIdentity
} from '../../core/main/codex-accounts/credentials/codex-auth-identity'
import { orcaAccounts } from '../adapters/orca/managed-accounts'
export function renew(profiles: Profiles, id: string, clients: Map<string, AccountClient>) {
  const client = clients.get(id)
  if (client instanceof Account && client.checking) {
    throw new Error('正在查询账户，请稍后重试。')
  }
  if (profiles.get(id).provider !== 'chatgpt') {
    throw new Error('仅支持 ChatGPT 登录')
  }
  const file = join(profiles.directory(id), 'auth.json')
  if (!existsSync(file)) {
    throw new Error('无法核对原登录身份，请重新授权。')
  }
  const previous = readFileSync(file, 'utf8')
  const baseline = readCodexAuthIdentity(previous)
  if (!baseline?.email || !(baseline.workspaceAccountId || baseline.providerAccountId)) {
    throw new Error('无法核对原账户和工作区，请重新授权。')
  }
  const match = orcaAccounts().accounts.find(
    ({ auth }) =>
      codexAuthMatchesSystemDefaultIdentity(previous, auth) &&
      codexAuthMatchesSystemDefaultIdentity(auth, previous) &&
      codexAuthIsFresher(auth, previous)
  )
  if (!match) {
    throw new Error('未找到同一账户和工作区的更新登录，请在 Orca 或系统 Codex 中重新登录。')
  }
  const tmp = `${file}.${randomUUID()}`
  try {
    writeFileSync(tmp, match.auth, { mode: 0o600, flag: 'wx' })
    if (readFileSync(file, 'utf8') !== previous) {
      throw new Error('登录已发生变化，请刷新后再试。')
    }
    renameSync(tmp, file)
    clients.delete(id)
  } finally {
    rmSync(tmp, { force: true })
  }
  return { imported: 0, updated: 1, duplicates: 0, skipped: 0 }
}
export function importOrca(profiles: Profiles, commit: (items: ProfileInfo[]) => void) {
  const { accounts, skipped, duplicates } = orcaAccounts()
  const items = profiles.list()
  const existing = items
    .filter((p) => p.provider === 'chatgpt')
    .flatMap((p) => {
      const file = join(profiles.directory(p.id), 'auth.json')
      return existsSync(file) ? [readFileSync(file, 'utf8')] : []
    })
  const choose = !existing.length && !items.some((p) => !p.disabled && p.provider !== 'chatgpt')
  const created: string[] = []
  try {
    for (const { name, auth } of accounts) {
      if (existing.some((previous) => codexAuthMatchesSystemDefaultIdentity(previous, auth))) {
        continue
      }
      let label = name.slice(0, 32)
      for (let i = 2; items.some((p) => p.name === label); i++) {
        const suffix = ` ${i}`
        label = name.slice(0, 32 - suffix.length) + suffix
      }
      const id = randomUUID()
      const item = profileInfo.parse({
        id,
        name: label,
        provider: 'chatgpt',
        archived: false,
        models: []
      })
      const dir = profiles.directory(id)
      mkdirSync(dir, { mode: 0o700 })
      created.push(dir)
      writeFileSync(join(dir, 'auth.json'), auth, { mode: 0o600, flag: 'wx' })
      items.push(item)
      existing.push(auth)
    }
    if (created.length) {
      commit(items)
    }
  } catch {
    for (const dir of created) {
      rmSync(dir, { recursive: true, force: true })
    }
    throw new Error('未能保存导入账户，请检查 Nexus 目录权限和可用空间。')
  }
  return {
    first: choose && created.length ? items[items.length - created.length].id : undefined,
    imported: created.length,
    duplicates: duplicates + accounts.length - created.length,
    skipped
  }
}

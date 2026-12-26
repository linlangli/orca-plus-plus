import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  profileInfo,
  profileId,
  type ProfileInfo,
  type ProfileAction
} from '../../protocol/profiles'
import { readCodexTopLevelModelProvider } from '../../../src/main/codex/structured/launch/codex-model-provider-config'

import type { Command } from '../../protocol'
import { codexAuthMatchesSystemDefaultIdentity } from '../../../src/main/codex-accounts/credentials/codex-auth-identity'
import { orcaAccounts } from '../adapters/orca/managed-accounts'
import { Account } from './account'
import { AgyAccount } from './agy-account'
export type AccountClient = Account | AgyAccount
export class Profiles {
  readonly agyCatalog = new Map<string, string[]>()

  account(
    c: Extract<Command, { method: 'account' }>,
    accounts: Map<string, AccountClient>,
    busy: boolean
  ) {
    const id = c.action === 'secondary' ? 'secondary' : (c.profile ?? 'default')
    if (c.action === 'secondary' && !existsSync(join(this.directory(id), 'auth.json'))) {
      return { status: 'signedOut', label: '未登录' }
    }
    if (this.list().find((p) => p.id === id)?.disabled) {
      return { status: 'signedOut', label: '已停用' }
    }
    const p = this.get(id)
    if (p.provider !== 'chatgpt' && p.provider !== 'antigravity') {
      return {
        status: 'external',
        label: new URL(p.endpoint!).host,
        detail: p.provider === 'anthropic' ? 'Claude Code' : 'Responses API'
      }
    }
    if (c.action === 'login' && busy) {
      throw new Error('请等待本机任务结束后再登录')
    }
    let account = accounts.get(id)
    if (!account) {
      account =
        p.provider === 'antigravity'
          ? new AgyAccount(
              this.directory(id),
              () => this.key(p),
              (ids) => {
                if (ids.length) {
                  this.agyCatalog.set(id, ids)
                }
              }
            )
          : new Account(this.directory(id))
      accounts.set(id, account)
    }
    return account.run(c.action, c.answer).then((state) => {
      if (c.profile === undefined && state.status === 'signedIn') {
        return {
          status: state.status,
          label: state.label,
          detail: state.detail,
          minutes: state.minutes,
          remaining: state.remaining
        }
      }
      return state
    })
  }

  constructor(private readonly home: string) {}
  directory(id: string) {
    profileId.parse(id)
    return id === 'default' ? this.home : join(dirname(this.home), `codex-${id}`)
  }
  private secretPath(id: string) {
    return join(dirname(this.home), `provider-${profileId.parse(id)}.key`)
  }
  private get path() {
    return join(dirname(this.home), 'profiles.json')
  }
  list(): ProfileInfo[] {
    const items: ProfileInfo[] = existsSync(this.path)
      ? profileInfo.array().parse(JSON.parse(readFileSync(this.path, 'utf8')))
      : []
    for (const [id, name] of [
      ['default', '个人'],
      ['secondary', '托管']
    ]) {
      if (
        !items.some((p) => p.id === id) &&
        (id === 'default' || existsSync(join(this.directory(id), 'auth.json')))
      ) {
        items.push({ id, name, provider: 'chatgpt', archived: false, models: [] })
      }
    }
    for (const item of items) {
      item.archived = false
    }
    return items
  }
  get(id: string) {
    const item = this.list().find((p) => p.id === id)
    if (item?.disabled) {
      throw new Error('此账户已停用，请重新启用或切换账户')
    }
    if (!item) {
      throw new Error('账户不可用，请刷新账户列表')
    }
    return item
  }
  async manage(action: ProfileAction, accounts: Map<string, AccountClient>, busy: boolean) {
    if (busy && ['delete', 'enable', 'editApi'].includes(action.kind)) {
      throw new Error('请等待主机任务和授权结束后再修改账户')
    }
    const list = this.change(action)
    if (action.kind === 'delete' || action.kind === 'enable' || action.kind === 'editApi') {
      const account = accounts.get(action.id)
      accounts.delete(action.id)
      await account?.close()
    }
    return list
  }
  importOrca() {
    const { accounts, skipped } = orcaAccounts()
    const items = this.list()
    const existing = items
      .filter((p) => p.provider === 'chatgpt')
      .flatMap((p) => {
        const file = join(this.directory(p.id), 'auth.json')
        return existsSync(file) ? [readFileSync(file, 'utf8')] : []
      })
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
        const dir = this.directory(id)
        mkdirSync(dir, { mode: 0o700 })
        created.push(dir)
        writeFileSync(join(dir, 'auth.json'), auth, { mode: 0o600, flag: 'wx' })
        items.push(item)
        existing.push(auth)
      }
      if (created.length) {
        this.write(items)
      }
    } catch {
      for (const dir of created) {
        rmSync(dir, { recursive: true, force: true })
      }
      throw new Error('未能保存导入账户，请检查 Nexus 目录权限和可用空间。')
    }
    return { imported: created.length, duplicates: accounts.length - created.length, skipped }
  }
  change(action: ProfileAction) {
    const items = this.list()
    if (action.kind === 'list') {
      return items
    }
    if (
      'name' in action &&
      items.some((p) => p.name === action.name && (!('id' in action) || action.id !== p.id))
    ) {
      throw new Error('账户名称已存在')
    }
    if (action.kind === 'enable') {
      const item = items.find((p) => p.id === action.id)
      if (!item) {
        throw new Error('账户已移除')
      }
      item.disabled = !action.enabled
      this.write(items)
      return items
    }
    if (action.kind === 'delete') {
      if (!items.some((p) => p.id === action.id)) {
        throw new Error('账户已删除或不存在')
      }
      const remaining = items.filter((p) => p.id !== action.id)
      this.write(remaining, () => {
        const home = this.directory(action.id)
        rmSync(join(home, 'auth.json'), { force: true })
        rmSync(join(home, '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), { force: true })
        rmSync(this.secretPath(action.id), { force: true })
      })
      this.agyCatalog.delete(action.id)
      return remaining
    }
    if ('id' in action) {
      const p = items.find((x) => x.id === action.id)
      if (!p) {
        throw new Error('账户不存在')
      }
      if (action.kind === 'editApi') {
        if (p.provider === 'chatgpt' || (p.provider === 'antigravity' && !p.keyAuth)) {
          throw new Error('账户类型不支持 API 密钥')
        }
        if (action.key) {
          const file = this.secretPath(p.id)
          const tmp = `${file}.${randomUUID()}`
          try {
            writeFileSync(tmp, action.key, { mode: 0o600, flag: 'wx' })
            renameSync(tmp, file)
          } finally {
            rmSync(tmp, { force: true })
          }
        }
        p.models = [...new Set(action.models)]
      }
      p.name = action.name
      p.icon = action.icon ?? p.icon
    } else {
      const id = randomUUID()
      const home = this.directory(id)
      mkdirSync(home, { mode: 0o700 })
      const item: ProfileInfo = {
        id,
        name: action.name,
        icon: action.icon,
        provider: action.provider,
        archived: false,
        models: []
      }
      if (action.kind === 'add' && action.provider === 'antigravity' && action.key) {
        item.keyAuth = true
        writeFileSync(this.secretPath(id), action.key, { mode: 0o600, flag: 'wx' })
      }
      if (action.kind === 'addApi') {
        item.endpoint = new URL(action.endpoint).href.replace(/\/+$/, '')
        item.models = [...new Set(action.models)]
        writeFileSync(this.secretPath(id), action.key, { mode: 0o600, flag: 'wx' })
        if (action.provider === 'responses') {
          const config = [
            `model = ${JSON.stringify(item.models[0])}`,
            'model_provider = "nexus"',
            '[shell_environment_policy]',
            'exclude = ["NEXUS_PROVIDER_KEY"]',
            '[model_providers.nexus]',
            'name = "Nexus"',
            'wire_api = "responses"',
            `base_url = ${JSON.stringify(item.endpoint)}`,
            'env_key = "NEXUS_PROVIDER_KEY"',
            'requires_openai_auth = false',
            ''
          ].join('\n')
          writeFileSync(join(home, 'config.toml'), config, { mode: 0o600, flag: 'wx' })
        }
      }
      items.push(item)
    }
    this.write(items)
    return items
  }
  private write(items: ProfileInfo[], beforeCommit?: () => void) {
    const tmp = `${this.path}.${randomUUID()}`
    try {
      writeFileSync(tmp, JSON.stringify(items), { mode: 0o600, flag: 'wx' })
      beforeCommit?.()
      renameSync(tmp, this.path)
    } finally {
      rmSync(tmp, { force: true })
    }
  }
  key(profile: ProfileInfo) {
    const home = this.directory(profile.id)
    if (
      profile.provider === 'chatgpt' ||
      (profile.provider === 'antigravity' && !profile.keyAuth)
    ) {
      return
    }
    if (profile.provider === 'responses') {
      const config = readFileSync(join(home, 'config.toml'), 'utf8')
      if (
        readCodexTopLevelModelProvider(config) !== 'nexus' ||
        !config.includes(`base_url = ${JSON.stringify(profile.endpoint)}\n`)
      ) {
        throw new Error('账户端点已改变，请重新配置')
      }
    }
    return readFileSync(this.secretPath(profile.id), 'utf8')
  }
}

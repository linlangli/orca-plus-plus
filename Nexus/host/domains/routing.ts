import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { discoverCodex } from '../adapters/orca/codex-discovery'
import { agyModels } from '../adapters/orca/agy-models'
import { Profiles } from './profiles'
import { selection, effort, type Selection, type RouteState } from '../../protocol/routing'
import type { Journal } from '../storage/journal'

const catalog = z.object({
  models: z.array(
    z.object({
      slug: z.string(),
      visibility: z.string().optional(),
      supported_reasoning_levels: z.array(z.object({ effort: z.string() }))
    })
  )
})
function models(home: string) {
  try {
    const cache = catalog.parse(JSON.parse(readFileSync(join(home, 'models_cache.json'), 'utf8')))
    return cache.models
      .filter((m) => m.visibility !== 'hide' && /^[a-zA-Z0-9._-]{1,96}$/.test(m.slug))
      .map((m) => ({
        id: m.slug,
        levels: m.supported_reasoning_levels.flatMap((l) => {
          const level = effort.safeParse(l.effort)
          return level.success ? [level.data] : []
        })
      }))
  } catch {
    return []
  }
}
function defaults(home: string): Selection {
  const file = join(home, 'config.toml')
  if (!existsSync(file)) {
    return { profile: 'default' }
  }
  const config = readFileSync(file, 'utf8').split(/^\s*\[/m, 1)[0]
  const model = config.match(/^model\s*=\s*"([a-zA-Z0-9._-]+)"/m)?.[1]
  const level = effort.safeParse(config.match(/^model_reasoning_effort\s*=\s*"(\w+)"/m)?.[1])
  return { profile: 'default', model, effort: level.success ? level.data : undefined }
}
export class Routing {
  private catalogs = new Map<string, RouteState['profiles'][number]['models']>()
  async discover(id: string) {
    const p = this.registry.get(id)
    if (p.provider !== 'chatgpt') {
      throw new Error('该账户不使用 Codex 目录')
    }
    const models = await discoverCodex(this.directory(id))
    this.catalogs.set(id, models)
  }
  readonly registry: Profiles
  constructor(private readonly home: string) {
    this.registry = new Profiles(home)
  }
  directory(profile: Selection['profile']) {
    return this.registry.directory(profile)
  }
  private file(id: string) {
    return join(dirname(this.home), 'routes', `${z.uuid().parse(id)}.json`)
  }
  read(id: string): Selection {
    const file = this.file(id)
    return existsSync(file)
      ? selection.parse(JSON.parse(readFileSync(file, 'utf8')))
      : { profile: 'default' }
  }
  private get preferenceFile() {
    return join(dirname(this.home), 'preferred-route.json')
  }
  private preferred() {
    if (!existsSync(this.preferenceFile)) {
      return
    }
    const choice = selection.parse(JSON.parse(readFileSync(this.preferenceFile, 'utf8')))
    if (
      !this.registry
        .list()
        .some(
          (p) =>
            !p.disabled &&
            p.id === choice.profile &&
            (!choice.model || !p.endpoint || p.models.includes(choice.model))
        )
    ) {
      return
    }
    return { profile: choice.profile, model: choice.model, effort: choice.effort }
  }
  initialize(journal: Journal, id: string) {
    if (!existsSync(this.file(id)) && journal.links.unused(id)) {
      const pref = this.preferred()
      if (pref) {
        this.write(this.file(id), pref)
      }
    }
    return id
  }
  query(
    journal: Journal,
    input: {
      sessionId: string
      choice?: Selection
      providers?: boolean
      setDefault?: boolean
      carry?: string
    }
  ) {
    const { sessionId: id, choice, carry, setDefault } = input
    const inherited = journal.links.inherited(id)
    if (
      carry &&
      (!choice || journal.links.mergedHistory(id) || !journal.links.unused(id) || setDefault)
    ) {
      throw new Error('只能将历史带入空白新会话')
    }
    if (choice && inherited && choice.profile !== this.read(id).profile && !setDefault) {
      throw new Error('请新建会话切换账户')
    }
    const state = this.options(journal, id, choice, setDefault)
    if (carry) {
      journal.links.carry(id, carry)
    }
    state.preferred = this.preferred()
    state.inherited = carry ?? inherited ?? journal.links.mergedHistory(id)
    if (input.providers) {
      return state
    }
    return {
      current: state.current,
      profiles: state.profiles
        .filter((p) => p.id === 'default' || p.id === 'secondary')
        .map(({ id, name, models }) => ({ id, name, models }))
    }
  }
  private options(
    journal: Journal,
    id: string,
    choice?: Selection,
    setDefault = false
  ): RouteState {
    const session = journal.queue.session(id)
    const current = existsSync(this.file(id)) ? this.read(id) : defaults(this.home)
    const profiles: RouteState['profiles'] = this.registry
      .list()
      .filter((p) => !p.disabled)
      .map((p) => ({
        id: p.id,
        name: p.name,
        provider: p.provider,
        models:
          p.provider === 'antigravity'
            ? agyModels(this.registry.agyCatalog.get(p.id) ?? [])
            : p.provider === 'chatgpt'
              ? (this.catalogs.get(p.id) ?? models(this.directory(p.id)))
              : p.models
                  .map((id) => ({
                    id,
                    levels:
                      p.provider === 'responses'
                        ? (['low', 'medium', 'high', 'xhigh'] as const)
                        : /^claude-(?:opus|sonnet)-4-[6-9]/i.test(id)
                          ? (['low', 'medium', 'high', 'max'] as const)
                          : []
                  }))
                  .map((m) => ({ ...m, levels: [...m.levels] }))
      }))
    if (!choice) {
      return { current, profiles }
    }
    if (session.items.length || ['running', 'approval', 'stopping'].includes(session.status)) {
      throw new Error('请等待当前任务与队列结束')
    }
    if (choice.fullAccess && (session.chat || choice.readOnly)) {
      throw new Error('完全访问仅适用于可编辑的项目会话')
    }
    if (!setDefault && session.hasThread && choice.profile !== current.profile) {
      throw new Error('请新建会话切换账户')
    }
    const profile = profiles.find((p) => p.id === choice.profile)
    if (
      profile &&
      profile.provider !== 'chatgpt' &&
      profile.provider !== 'antigravity' &&
      !choice.model
    ) {
      throw new Error('请选择模型')
    }
    const model = profile?.models.find((m) => m.id === choice.model)
    const unchanged =
      choice.profile === current.profile &&
      choice.model === current.model &&
      choice.effort === current.effort
    if (
      !profile ||
      (!unchanged &&
        ((choice.model && !model) || (choice.effort && !model?.levels.includes(choice.effort))))
    ) {
      throw new Error('请重新选择账户与模型')
    }
    if (setDefault) {
      this.write(this.preferenceFile, {
        profile: choice.profile,
        model: choice.model,
        effort: choice.effort
      })
      return { current, profiles }
    }
    this.write(this.file(id), choice)
    return { current: choice, profiles }
  }
  private write(file: string, choice: Selection) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = `${file}.${randomUUID()}`
    try {
      writeFileSync(tmp, JSON.stringify(choice), { mode: 0o600, flag: 'wx' })
      renameSync(tmp, file)
    } finally {
      rmSync(tmp, { force: true })
    }
  }
}

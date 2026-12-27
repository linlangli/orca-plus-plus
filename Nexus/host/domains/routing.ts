import { defaults } from './codex-defaults'
import type { ProjectAction } from '../../protocol/project'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { discoverCodex } from '../adapters/orca/codex-discovery'
import { routeProfiles } from './route-profiles'
import { lastTiming } from '../adapters/orca/codex-timing'
import { Profiles, type AccountClient } from './profiles'
import { engine } from '../../protocol/profiles'
import type { Snapshot } from '../../protocol'
import {
  chatPermission,
  effortLabels,
  selection,
  type Selection,
  type RouteRequest,
  type RouteState
} from '../../protocol/routing'
import type { Journal } from '../storage/journal'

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
  execution(journal: Journal, id: string) {
    const route = this.read(id)
    return journal.projects.reviewer(id) ? { ...route, readOnly: true, fullAccess: false } : route
  }
  read(id: string): Selection {
    const file = this.file(id)
    if (!existsSync(file)) {
      return { profile: 'default' }
    }
    const saved = selection.parse(JSON.parse(readFileSync(file, 'utf8')))
    // Mixed Anthropic accounts previously stored Claude session IDs for every model.
    if (
      !saved.agent &&
      saved.model &&
      this.registry.list().some((p) => p.id === saved.profile && p.provider === 'relay')
    ) {
      saved.agent = 'claude'
    }
    return saved
  }
  private get preferenceFile() {
    return join(dirname(this.home), 'preferred-route.json')
  }
  overview() {
    return { preferred: this.preferred()?.profile ?? 'default', timing: lastTiming }
  }
  importOrca(renew: string | undefined, clients: Map<string, AccountClient>) {
    if (renew) {
      return { ...this.registry.renew(renew, clients), selected: false }
    }
    const { first, ...summary } = this.registry.importOrca()
    const selected = !!first && !existsSync(this.preferenceFile)
    if (selected) {
      this.write(this.preferenceFile, { profile: first })
    }
    return { ...summary, selected, updated: 0 }
  }
  private preferred() {
    if (!existsSync(this.preferenceFile)) {
      return
    }
    const choice = selection.parse(JSON.parse(readFileSync(this.preferenceFile, 'utf8')))
    const profile = this.registry
      .list()
      .find(
        (p) =>
          !p.disabled &&
          p.id === choice.profile &&
          (!choice.model || !p.endpoint || p.models.includes(choice.model))
      )
    if (!profile) {
      return
    }
    if (profile.provider === 'relay') {
      choice.agent ??= 'auto'
    }
    return choice
  }
  project(journal: Journal, id: string, action: ProjectAction) {
    const result = journal.projects.manage(id, action)
    if (result.sessionId && action.kind === 'invite') {
      this.initialize(journal, result.sessionId, action.botId)
    }
    return result
  }
  initialize(journal: Journal, id: string, botId?: string) {
    if (!existsSync(this.file(id)) && journal.links.unused(id)) {
      const pref = botId
        ? {
            ...(existsSync(this.file(botId)) ? this.read(botId) : defaults(this.home)),
            readOnly: true,
            fullAccess: false
          }
        : this.preferred()
      if (pref) {
        this.write(this.file(id), pref)
      }
    }
    return id
  }
  private lastRoutes = new Map<string, Selection>()
  private generation = ''
  remote(snapshot: Snapshot | null) {
    if (!snapshot) {
      return null
    }
    const stamp = snapshot.revision.split('.')[2]
    if (this.generation !== stamp) {
      this.lastRoutes.clear()
      this.generation = stamp
    }
    const routes = new Map<string, Selection>()
    const accounts = new Map(this.registry.list().map((p) => [p.id, p]))
    const fallback = defaults(this.home)
    const chats = new Set(snapshot.workspaces.filter((w) => w.kind === 'chat').map((w) => w.id))
    for (const session of snapshot.sessions) {
      const file = this.file(session.id)
      const choice =
        this.lastRoutes.get(session.id) ?? (existsSync(file) ? this.read(session.id) : fallback)
      if (choice !== fallback) {
        routes.set(session.id, choice)
      }
      const profile = accounts.get(choice.profile)
      const agent = engine(profile?.provider, choice)
      const permission =
        agent === 'Gemini CLI'
          ? '仅聊天'
          : chats.has(session.workspaceId)
            ? chatPermission(choice)
            : choice.readOnly || session.roleName
              ? '只读'
              : choice.fullAccess
                ? '完全访问'
                : session.canEdit || agent === 'Claude Code'
                  ? '编辑需确认'
                  : '按需审批'
      const model = choice.model ?? (choice.profile === 'default' ? fallback.model : undefined)
      session.remote = {
        account: profile?.name.replace(/[^\s@]+@[^\s@]+/g, '已隐藏邮箱') ?? '账户已删除',
        model: model ?? '主机默认模型',
        agent: profile ? agent : '未选择',
        permission,
        level: choice.effort ? effortLabels[choice.effort] : undefined,
        unavailable: !profile || !!profile.disabled
      }
    }
    this.lastRoutes = routes
    return snapshot
  }
  async resolve(journal: Journal, input: RouteRequest, busy: boolean) {
    if (input.choice && busy) {
      throw new Error('请稍后重试')
    }
    if (input.discover) {
      await this.discover(input.discover)
    }
    return this.query(journal, input)
  }
  private query(journal: Journal, input: RouteRequest) {
    const { sessionId: id, choice, carry, setDefault } = input
    const inherited = journal.links.inherited(id)
    if (
      (carry || input.roleFrom) &&
      (!choice || journal.links.mergedHistory(id) || !journal.links.unused(id) || setDefault)
    ) {
      throw new Error('只能将历史带入空白新会话')
    }
    if (choice && inherited && choice.profile !== this.read(id).profile && !setDefault) {
      throw new Error('请新建会话切换账户')
    }
    const state = this.options(journal, id, choice, setDefault)
    if (carry || input.roleFrom) {
      journal.links.carry(id, carry, input.roleFrom)
    }
    if (input.attachmentsFor) {
      state.images = journal.links.images(id, input.attachmentsFor)
      state.references = journal.links.references(id, input.attachmentsFor)
    }
    if (choice) {
      journal.capabilitiesChanged()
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
    if (journal.projects.reviewer(id)) {
      current.readOnly = true
      current.fullAccess = false
      if (choice && !setDefault) {
        if (choice.fullAccess) {
          throw new Error('协作 Bot 仅可只读评审')
        }
        choice = { ...choice, readOnly: true }
      }
    }
    const profiles = routeProfiles(this.registry, this.catalogs)
    if (!choice) {
      return { current, profiles }
    }
    if (session.items.length || ['running', 'approval', 'stopping'].includes(session.status)) {
      throw new Error('请等待当前任务与队列结束')
    }
    if (choice.fullAccess && ((session.chat && !choice.chatEdit) || choice.readOnly)) {
      throw new Error('完全访问仅适用于可编辑会话')
    }
    if (!setDefault && session.hasThread && choice.profile !== current.profile) {
      throw new Error('请新建会话切换账户')
    }
    const selectedId = choice.profile
    const profile = profiles.find((p) => p.id === selectedId)
    if (profile?.provider === 'relay') {
      choice = { ...choice, agent: choice.agent ?? 'auto' }
      if (choice.agent !== 'auto') {
        choice.effort = undefined
      }
      const agent = engine(profile.provider, choice)
      if (!setDefault && session.hasThread && agent !== engine(profile.provider, current)) {
        throw new Error('请新建会话切换执行器')
      }
      if (agent === 'Gemini CLI') {
        choice = { ...choice, chatEdit: undefined, readOnly: true, fullAccess: false }
      }
    } else if (choice.agent) {
      throw new Error('仅中转站允许选择执行器')
    }
    if (profile && !['chatgpt', 'antigravity'].includes(profile.provider) && !choice.model) {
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
        agent: choice.agent,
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

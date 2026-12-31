import { RouteSnapshot } from './route-snapshot'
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
import {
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
  readonly snapshot: RouteSnapshot
  constructor(private readonly home: string) {
    this.registry = new Profiles(home)
    this.snapshot = new RouteSnapshot(this, home)
  }
  directory(profile: Selection['profile']) {
    return this.registry.directory(profile)
  }
  private file(id: string) {
    return join(dirname(this.home), 'routes', `${z.uuid().parse(id)}.json`)
  }
  execution(journal: Journal, id: string, route = this.read(id)) {
    if (journal.projects.reviewer(id) || (route.agent && engine('relay', route) === 'Gemini CLI')) {
      return { ...route, chatEdit: undefined, readOnly: true, fullAccess: false }
    }
    return route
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
      if (!botId && !journal.queue.session(id).chat && !journal.projects.reviewer(id)) {
        this.write(this.file(id), { ...(pref ?? defaults(this.home)), fullAccess: true })
      } else if (pref) {
        this.write(this.file(id), pref)
      }
    }
    return id
  }
  checkInput(journal: Journal, sessionId: string, images?: string[], selected?: Selection) {
    const choice = this.execution(journal, sessionId, selected)
    const agent = engine(this.registry.get(choice.profile).provider, choice)
    if (agent === 'Gemini CLI' && images?.length) {
      throw new Error('Gemini CLI 仅支持文字，请移除图片或切换模型')
    }
    return { agent, choice }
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
    const session = journal.queue.session(id)
    const state = this.options(journal, id, session.chat, choice, setDefault)
    const current = state.current
    const selected = state.profiles.find((p) => p.id === current.profile)
    if (selected) {
      state.thread = journal.threads.views(id)(
        id,
        {
          profile: current.profile,
          model: current.model,
          agent: engine(selected.provider, current)
        },
        session.canEdit
      )
    }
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
    chat: boolean,
    choice?: Selection,
    setDefault = false
  ): RouteState {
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
    if (choice.fullAccess && ((chat && !choice.chatEdit) || choice.readOnly)) {
      throw new Error('完全访问仅适用于可编辑会话')
    }
    const selectedId = choice.profile
    const profile = profiles.find((p) => p.id === selectedId)
    if (profile?.provider === 'relay') {
      choice = { ...choice, agent: choice.agent ?? 'auto' }
      if (choice.agent !== 'auto') {
        choice.effort = undefined
      }
    } else if (choice.agent) {
      throw new Error('仅中转站允许选择执行器')
    }
    if (profile && !['chatgpt', 'antigravity'].includes(profile.provider) && !choice.model) {
      throw new Error('请选择模型')
    }
    const selectedModel = choice.model
    const model = profile?.models.find((m) => m.id === selectedModel)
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
    const agent = engine(
      this.registry.list().find((p) => p.id === current.profile)?.provider,
      current
    )
    const changed = current.profile !== choice.profile || agent !== engine(profile.provider, choice)
    if (changed || current.model !== choice.model) {
      journal.threads.adopt(id, { profile: current.profile, agent, model: current.model })
    }
    if (changed && chat && choice.fullAccess && !journal.links.unused(id)) {
      choice = { ...choice, fullAccess: false }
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

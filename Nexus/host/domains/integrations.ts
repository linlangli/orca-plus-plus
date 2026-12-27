import { estimateTokens } from '../../core/shared/text/token-estimate'
import { skillEntry, serverEntry } from './integration-entry'
import { importOrcaIntegrations } from './orca-integrations'
import { codexBotId } from '../../protocol/bots'
import type {
  Integration,
  IntegrationAction,
  IntegrationView,
  ServerConfig
} from '../../protocol/integrations'
import type { Database } from '../adapters/orca/runtime'
import { integrationRuntime } from './integration-runtime'
import { discover } from './mcp-client'
import { readSkill } from './skill-source'
import type { AgentInput } from '../adapters/orca/agent-input'
export type Entry = Omit<Integration, 'active' | 'tools'> & {
  tools: (Integration['tools'][number] & { schema: string })[]
  server?: ServerConfig
  body?: string
  bots: string[]
  off: string[]
}
function view(e: Entry, active = true, detail = true): Integration {
  const { server: _server, body, bots: _bots, off: _off, tools, ...rest } = e
  return {
    ...rest,
    active,
    tools: tools.map(({ schema: _schema, ...t }) => t),
    description: detail && body ? body : e.description
  }
}
export class Integrations {
  private previews = new Map<string, { entry: Entry; expires: number }>()
  constructor(private db: Database) {
    db.exec('CREATE TABLE IF NOT EXISTS integrations(id TEXT PRIMARY KEY, config TEXT NOT NULL)')
  }
  private all(): Entry[] {
    return this.db
      .prepare('SELECT config FROM integrations ORDER BY rowid')
      .all()
      .map((r) => JSON.parse(String(r.config)))
  }
  private save(e: Entry) {
    this.db
      .prepare(
        'INSERT INTO integrations VALUES(?,?) ON CONFLICT(id) DO UPDATE SET config=excluded.config'
      )
      .run(e.id, JSON.stringify(e))
  }
  private get(id: string) {
    const r = this.db.prepare('SELECT config FROM integrations WHERE id=?').get(id)
    if (!r) {
      throw new Error('该集成已移除')
    }
    const e: Entry = JSON.parse(String(r.config))
    return e
  }
  private context(id: string) {
    const row = this.db
      .prepare(
        'SELECT projectId, EXISTS(SELECT 1 FROM custom_bots WHERE id=s.id) AS bot FROM sessions s JOIN workspaces w ON w.id=s.workspaceId WHERE s.id=?'
      )
      .get(id)
    if (!row) {
      throw new Error('找不到会话')
    }
    return { id, bot: !!row.bot || id === codexBotId, project: row.projectId }
  }
  private ready(e: Entry, id: string) {
    const ctx = this.context(id)
    return (
      e.enabled &&
      !e.off.includes(id) &&
      (ctx.bot
        ? e.bots.includes(id) && (e.scope === 'global' || e.scope === id)
        : e.scope === 'global' || e.scope === ctx.project)
    )
  }
  private targets() {
    return [
      ...this.db
        .prepare('SELECT id,name FROM projects WHERE id NOT IN (SELECT id FROM removed_projects)')
        .all()
        .map((r) => ({ id: String(r.id), name: String(r.name), bot: false })),
      ...this.db
        .prepare('SELECT id,title FROM sessions WHERE id=? OR id IN (SELECT id FROM custom_bots)')
        .all(codexBotId)
        .map((r) => ({ id: String(r.id), name: String(r.title), bot: true }))
    ]
  }
  private list(session?: string, bot?: string): IntegrationView {
    const targets = this.targets()
    let entries = this.all()
    if (bot) {
      if (!this.context(bot).bot) {
        throw new Error('无效的机器人')
      }
      entries = entries.filter((e) => e.scope === 'global' || e.scope === bot)
    }
    if (session) {
      entries = entries.filter((e) => this.ready({ ...e, off: [] }, session))
    }
    return {
      targets,
      items: entries.map((e) =>
        view(
          e,
          session ? !e.off.includes(session) : bot ? e.bots.includes(bot) : e.enabled,
          !session && !bot
        )
      )
    }
  }
  async manage(a: IntegrationAction): Promise<IntegrationView> {
    if (a.kind === 'importOrca') {
      const report = await importOrcaIntegrations(
        this.db,
        () => this.all(),
        (e) => this.save(e)
      )
      return { ...this.list(), report }
    }
    if (a.kind === 'list') {
      return this.list(a.session, a.bot)
    }
    if (a.kind === 'preview' || a.kind === 'test') {
      const entry = a.kind === 'preview' ? await skillEntry(a.source) : serverEntry(a.server)
      if (entry.server) {
        entry.tools = await discover(entry.server)
      }
      for (const [key, v] of this.previews) {
        if (v.expires < Date.now() || this.previews.size >= 16) {
          this.previews.delete(key)
        }
      }
      this.previews.set(entry.id, { entry, expires: Date.now() + 600000 })
      return { ...this.list(), preview: view(entry) }
    }
    if (a.kind === 'reset') {
      for (const e of this.all()) {
        if (e.off.includes(a.session)) {
          e.off = e.off.filter((id) => id !== a.session)
          this.save(e)
        }
      }
      return this.list(a.session)
    }
    if (a.kind === 'remove') {
      this.db.prepare('DELETE FROM integrations WHERE id=?').run(a.id)
      return this.list()
    }
    if (a.kind === 'install') {
      const p = this.previews.get(a.ticket)
      if (!p || p.expires < Date.now()) {
        throw new Error('预览已过期，请重新检查')
      }
      const e = p.entry
      if (this.all().some((item) => item.name === e.name)) {
        throw new Error('名称已存在，请更新已有集成或更换名称')
      }
      e.scope = a.scope
      e.enabled = a.enabled
      if (this.targets().some((t) => t.bot && t.id === a.scope)) {
        e.bots = [a.scope]
      }
      this.save(e)
      this.previews.delete(a.ticket)
      return this.list()
    }
    const e = this.get(a.id)
    if (a.kind === 'toggle') {
      if (!this.ready({ ...e, off: [] }, a.session)) {
        throw new Error('此工具已不可用')
      }
      e.off = e.off.filter((id) => id !== a.session)
      if (!a.on) {
        e.off.push(a.session)
      }
      this.save(e)
      return this.list(a.session)
    }
    if (a.kind === 'assign') {
      if (!this.context(a.bot).bot || (e.scope !== 'global' && e.scope !== a.bot)) {
        throw new Error('超出可用范围')
      }
      e.bots = e.bots.filter((id) => id !== a.bot)
      if (a.on) {
        e.bots.push(a.bot)
      }
      this.save(e)
      return this.list(undefined, a.bot)
    }
    if (a.kind === 'configure') {
      if (a.enabled !== undefined) {
        if (a.enabled && e.server && !e.tools.length) {
          throw new Error('请先刷新服务器并确认工具列表')
        }
        e.enabled = a.enabled
      }
      if (a.scope) {
        e.scope = a.scope
        if (a.scope !== 'global') {
          e.bots = this.targets().some((t) => t.bot && t.id === a.scope) ? [a.scope] : []
        }
      }
      if (a.tool) {
        const t = e.tools.find((t) => t.name === a.tool?.name)
        if (t) {
          t.permission = a.tool.permission
        }
      }
      this.save(e)
    } else {
      if (e.server) {
        const config = { ...e.server, token: a.token ?? e.server.token }
        const tools = await discover(config)
        const latest = this.get(e.id)
        latest.tools = tools.map((t) => ({
          ...t,
          permission:
            latest.tools.find(
              (old) =>
                old.name === t.name && old.schema === t.schema && old.description === t.description
            )?.permission ?? 'ask'
        }))
        latest.server = config
        latest.failed = false
        this.save(latest)
      } else {
        const skill = await readSkill(e.source)
        if (skill.name !== e.name) {
          throw new Error('技能名称发生变化，请作为新技能导入')
        }
        this.save({ ...this.get(e.id), ...skill })
      }
    }
    return this.list()
  }
  prepare(
    id: string,
    prompt: string,
    signal: AbortSignal,
    emit: AgentInput['onEvent'],
    approve: AgentInput['approve'],
    mcp: boolean
  ) {
    const all = this.all()
    const entries = all.filter((e) => this.ready(e, id) && (!e.server || mcp))
    const record = (e: Entry, start: number, success: boolean, content: string[]) => {
      if (!this.db.prepare('SELECT 1 FROM integrations WHERE id=?').get(e.id)) {
        return
      }
      const latest = this.get(e.id)
      latest.calls++
      const elapsed = Date.now() - start
      latest.duration += elapsed
      const today = Math.floor(start / 86400000)
      latest.history ??= {}
      const bucket = (latest.history[today] ??= { calls: 0, duration: 0, failures: 0 })
      const tokens = estimateTokens(content)
      if (tokens !== undefined) {
        bucket.estimatedTokens = (bucket.estimatedTokens ?? 0) + tokens
        bucket.measuredCalls = (bucket.measuredCalls ?? 0) + 1
      }
      bucket.calls++
      bucket.duration += elapsed
      if (!success) {
        bucket.failures++
      }
      for (const day of Object.keys(latest.history)) {
        if (Number(day) < today - 29) {
          delete latest.history[day]
        }
      }
      latest.failed = !success
      this.save(latest)
    }
    return integrationRuntime(
      all,
      entries,
      (key) => {
        const e = this.get(key)
        return this.ready(e, id) ? e : undefined
      },
      record,
      prompt,
      signal,
      emit,
      approve,
      mcp
    )
  }
}

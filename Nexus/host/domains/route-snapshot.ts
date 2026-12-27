import type { Snapshot } from '../../protocol'
import { chatPermission, effortLabels, type Selection } from '../../protocol/routing'
import { engine } from '../../protocol/profiles'
import type { Journal } from '../storage/journal'
import { defaults } from './codex-defaults'
import type { Routing } from './routing'
export class RouteSnapshot {
  constructor(
    private readonly routing: Routing,
    private readonly home: string
  ) {}
  private lastRoutes = new Map<string, Selection>()
  private generation = ''
  present(snapshot: Snapshot | null, journal: Journal, remote: boolean) {
    if (!snapshot) {
      return null
    }
    const [boot, , revision] = snapshot.revision.split('.')
    const stamp = `${boot}.${revision}`
    if (this.generation !== stamp) {
      this.lastRoutes.clear()
      this.generation = stamp
    }
    const routes = new Map<string, Selection>()
    const accounts = new Map(this.routing.registry.list().map((p) => [p.id, p]))
    const fallback = defaults(this.home)
    const view = journal.threads.views()
    const chats = new Set(snapshot.workspaces.filter((w) => w.kind === 'chat').map((w) => w.id))
    for (const session of snapshot.sessions) {
      const choice = this.lastRoutes.get(session.id) ?? this.routing.read(session.id)
      routes.set(session.id, choice)
      const profile = accounts.get(choice.profile)
      const agent = engine(profile?.provider, choice)
      const thread = view(
        session.id,
        {
          profile: choice.profile,
          agent,
          model: choice.model
        },
        session.canEdit
      )
      session.canEdit = !chats.has(session.workspaceId) && thread.canEdit
      if (!remote) {
        continue
      }
      const permission =
        agent === 'Gemini CLI'
          ? '仅聊天'
          : chats.has(session.workspaceId)
            ? chatPermission(choice)
            : choice.readOnly || session.roleName
              ? '只读'
              : choice.fullAccess && thread.canEdit
                ? '完全访问'
                : session.canEdit
                  ? '编辑需确认'
                  : '按需审批'
      const model = choice.model ?? (choice.profile === 'default' ? fallback.model : undefined)
      session.remote = {
        thread,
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
}

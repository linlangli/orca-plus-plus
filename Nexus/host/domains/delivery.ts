import { engine } from '../../protocol/profiles'
import type { Snapshot } from '../../protocol'
import { selection, type Selection } from '../../protocol/routing'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { citationLabel, type Citation } from '../../protocol/citations'
import type { Delivery } from '../../protocol/delivery'
import type { Routing } from './routing'
import type { Journal } from '../storage/journal'
import type { MessageQueue } from '../storage/message-queue'
import { resolveCitations } from './citations'
import { folder, type Runs } from './runs'

type SessionState = ReturnType<MessageQueue['session']>

function userText(prompt: string, items: Citation[]) {
  return items.length ? `${prompt}\n\n引用 · ${items.map(citationLabel).join('、')}` : prompt
}

function inProgress(status: string) {
  return ['running', 'approval', 'stopping'].includes(status)
}

export class DeliveryService {
  private readonly queue: MessageQueue
  private readonly steering = new Set<string>()
  private readonly work = new Set<Promise<unknown>>()
  constructor(
    private readonly journal: Journal,
    private readonly runs: Runs,
    private readonly routing: Routing,
    private readonly allowed: (device?: string) => boolean
  ) {
    this.queue = journal.queue
    runs.settled = (sessionId, completed) => {
      if (!completed) {
        this.queue.pause(sessionId, '上一轮未完成，请核对后继续')
      } else if (!this.steering.has(sessionId)) {
        this.advance(sessionId)
      }
    }
  }
  get busy() {
    return !!this.work.size
  }
  async drain() {
    await Promise.allSettled(this.work)
  }
  private async track<T>(work: Promise<T>) {
    this.work.add(work)
    try {
      return await work
    } finally {
      this.work.delete(work)
    }
  }
  private identity(sessionId: string, saved?: string) {
    const route = saved?.startsWith('{')
      ? selection.parse(JSON.parse(saved).route)
      : this.routing.read(sessionId)
    return JSON.stringify({ route, stamp: this.stamp(route) })
  }
  snapshot(after: number, known: string | undefined, remote: boolean) {
    const snapshot = this.journal.snapshot(after, known, (id) => this.runs.capabilities(id))
    this.labelQueue(snapshot)
    return this.routing.snapshot.present(snapshot, this.journal, remote)
  }
  private labelQueue(snapshot: Snapshot | null) {
    const sessions = snapshot?.sessions.filter((s) => s.queue.items.length)
    if (!sessions?.length) {
      return
    }
    const routes = this.queue.routes()
    const profiles = new Map(this.routing.registry.list().map((p) => [p.id, p]))
    for (const session of sessions) {
      const current = this.identity(session.id)
      const mixed = session.queue.items.some((item) => routes.get(item.id) !== current)
      if (!mixed) {
        continue
      }
      for (const item of session.queue.items) {
        const saved = routes.get(item.id)
        const route = saved?.startsWith('{') ? selection.parse(JSON.parse(saved).route) : undefined
        const profile = route && profiles.get(route.profile)
        item.target = {
          account:
            profile?.name.replace(/[^\s@]+@[^\s@]+/g, '已隐藏邮箱') ??
            (route ? '账户已删除' : '原账户待核对'),
          model: route?.model,
          agent: profile ? engine(profile.provider, route) : '不可用',
          different: saved !== current
        }
      }
    }
  }
  private queuedRoute(account: string) {
    if (!account.startsWith('{')) {
      throw new Error('旧版排队消息需要核对账户后再继续')
    }
    const value = JSON.parse(account)
    const route = selection.parse(value.route)
    if (this.stamp(route) !== value.stamp) {
      throw new Error('账户配置已变化，请核对后继续')
    }
    this.routing.registry.get(route.profile)
    return route
  }
  private stamp(route: Selection) {
    const home = this.routing.directory(route.profile)
    return [
      join(home, 'auth.json'),
      join(home, 'config.toml'),
      this.routing.registry.secretPath(route.profile)
    ]
      .map((name) => {
        const s = statSync(name, { bigint: true, throwIfNoEntry: false })
        return s ? [s.dev, s.ino, s.ctimeNs, s.size].join('.') : '-'
      })
      .join('/')
  }
  private async resolve(q: SessionState, items: Citation[], device?: string) {
    if (!items.length) {
      return ''
    }
    if (q.chat || device !== undefined) {
      throw new Error('文件引用仅限执行主机上的项目会话')
    }
    if (folder(q.root) !== q.root) {
      throw new Error('工作目录已改变，请核对后重新打开')
    }
    return resolveCitations(q.root, this.journal.hostId, q.workspaceId, items)
  }
  private authorize(device?: string) {
    if (!this.allowed(device)) {
      throw new Error('设备授权或账户状态已变化，请重新核对')
    }
  }

  send(
    sessionId: string,
    id: string,
    prompt: string,
    items: Citation[] = [],
    device?: string,
    images?: string[]
  ) {
    if (!items.length) {
      return this.runs.send(
        sessionId,
        id,
        images?.length ? `${prompt}\n📎 图片 × ${images.length}` : prompt,
        prompt,
        undefined,
        { images }
      )
    }
    const state = this.queue.session(sessionId)
    return this.track(
      this.resolve(state, items, device).then((prefix) => {
        this.authorize(device)
        return this.runs.send(
          sessionId,
          id,
          userText(prompt, items) + (images?.length ? `\n📎 图片 × ${images.length}` : ''),
          prefix + prompt,
          undefined,
          { images, refs: items }
        )
      })
    )
  }

  deliver(sessionId: string, action: Delivery, device?: string) {
    if (this.steering.has(sessionId)) {
      throw new Error('正在确认本轮补充')
    }
    if (action.kind === 'steer' || action.kind === 'promote') {
      return this.track(this.steer(sessionId, action, device))
    }
    if (action.kind === 'enqueue' && action.images?.length) {
      this.routing.checkInput(this.journal, sessionId, action.images)
    }
    if (action.kind === 'enqueue' && action.citations.length) {
      return this.track(
        this.resolve(this.queue.session(sessionId), action.citations, device).then(() => {
          this.authorize(device)
          if (this.steering.has(sessionId)) {
            throw new Error('正在确认本轮补充')
          }
          return this.queue.mutate(sessionId, action, this.identity(sessionId), device)
        })
      )
    }
    const version = this.queue.mutate(
      sessionId,
      action,
      this.identity(sessionId),
      device,
      (account) => {
        if (device) {
          this.queuedRoute(account)
          return account
        }
        return this.identity(sessionId, account)
      }
    )
    if (action.kind !== 'pause' && action.kind !== 'enqueue') {
      this.advance(sessionId)
    }
    return version
  }

  private async steer(
    sessionId: string,
    action: Extract<Delivery, { kind: 'steer' | 'promote' }>,
    device?: string
  ) {
    const { id, runId } = action
    const q = this.queue.session(sessionId)
    const source = action.kind === 'steer' ? action : q.items.find((item) => item.id === id)
    if (!source || (action.kind === 'promote' && (q.version !== action.version || q.paused))) {
      throw new Error('请先核对队列状态')
    }
    if (device && action.kind === 'promote' && q.items.some((item) => item.citations.length)) {
      throw new Error('含文件引用的队列请在执行主机处理')
    }
    if ('imageCount' in source && source.imageCount) {
      throw new Error('图片消息只能排队发送')
    }
    const body = userText(source.prompt, source.citations)
    if (action.kind === 'steer' && this.queue.checkSteer(id, runId, body)) {
      return q.version
    }
    if (runId !== q.runId || q.status !== 'running') {
      throw new Error('当前轮次不可补充，消息已保留')
    }
    if (!this.runs.canSteer(runId)) {
      throw new Error('当前执行器暂不可即时补充，排队消息保持不变')
    }
    if ('account' in source && this.identity(sessionId) !== source.account) {
      throw new Error('这条消息的账户或设置不同，将按原设置排队发送')
    }
    this.steering.add(sessionId)
    let accepted = false
    try {
      const prefix = await this.resolve(q, source.citations, device)
      this.authorize(device)
      if ('account' in source) {
        this.authorize(source.device)
        if (this.identity(sessionId) !== source.account) {
          throw new Error('账户配置有变化，请重新核对')
        }
      }
      await this.runs.supplement(sessionId, runId, id, prefix + source.prompt, () => {
        this.queue.delivered(sessionId, runId, id, body, action.kind === 'promote')
        accepted = true
      })
      return q.version + Number(action.kind === 'promote')
    } finally {
      this.steering.delete(sessionId)
      if (!accepted && action.kind === 'promote') {
        this.queue.pause(sessionId, '未确认补充结果，请核对后继续')
      }
      if (this.queue.session(sessionId).status === 'idle') {
        this.advance(sessionId)
      }
    }
  }

  private advance(sessionId: string) {
    const q = this.queue.session(sessionId)
    const item = q.items[0]
    if (q.paused || !item || inProgress(q.status)) {
      return
    }
    const next = this.resolve(q, item.citations, item.device)
      .then((prefix) => {
        if (!this.queue.atVersion(sessionId, q.version)) {
          return
        }
        this.authorize(item.device)
        const route = this.queuedRoute(item.account)
        const images = this.queue.images(item.id)
        this.runs.send(
          sessionId,
          item.id,
          userText(item.prompt, item.citations) +
            (images?.length ? `\n📎 图片 × ${images.length}` : ''),

          prefix + item.prompt,
          q.version,
          { images, refs: item.citations },
          route
        )
      })
      .catch((reason) => {
        if (this.queue.atVersion(sessionId, q.version)) {
          this.queue.pause(sessionId, reason instanceof Error ? reason.message : '发送前核对失败')
        }
      })
    void this.track(next)
  }
}

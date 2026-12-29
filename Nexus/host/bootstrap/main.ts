import { workFiles } from '../domains/workbench-files'
import { privateDirectory } from './private-directory'
import type { BotSettings } from '../../protocol/bots'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, renameSync, rmSync, rmdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setImmediate } from 'node:timers'
import { z } from 'zod'
import { metadata, root } from '../../client/local'
import { remoteCommands, request, version } from '../../protocol'
import { acquireOrcadInstanceLock, UnixSocketTransport } from '../adapters/orca/runtime'
import { Journal } from '../storage/journal'
import { Runs, folder } from '../domains/runs'
import { DeliveryService } from '../domains/delivery'
import { inspectWorkspaceFiles } from './workspace-files'
import { probeProvider } from '../domains/provider-probe'
import { Routing } from '../domains/routing'
import type { AccountClient } from '../domains/profiles'
import { planWorktree, createWorktree } from '../domains/worktree'
import { remoteAccess } from './remote-access'

async function serve() {
  process.umask(0o077)
  privateDirectory(root)
  const lock = acquireOrcadInstanceLock(root, {
    version: () => 'nexus-m1',
    onExclusivityLost: () => process.exit(1)
  })
  const home = privateDirectory(join(root, 'codex'))
  const chats = privateDirectory(join(root, 'chats'))
  const journal = new Journal(join(root, 'nexus.sqlite'))
  const routing = new Routing(home)
  const runs = new Runs(journal, routing)
  const accounts = new Map<string, AccountClient>()
  const authorizing = () => [...accounts.values()].some((a) => a.pending)
  const creating = new Set<Promise<string>>()
  const busy = () => runs.busy || delivery.busy || creating.size > 0 || authorizing()
  const token = randomBytes(32).toString('hex')
  const windows = process.platform === 'win32'
  const socketRoot = windows ? null : mkdtempSync('/tmp/nexus-')
  const socket = socketRoot ? join(socketRoot, 'rpc') : `\\\\.\\pipe\\nexus-${randomUUID()}`
  const transport = new UnixSocketTransport({
    endpoint: socket,
    kind: windows ? 'named-pipe' : 'unix'
  })
  const access = remoteAccess(
    root,
    (id, command) => dispatch({ version, hostId: journal.hostId, command }, id),
    async (deviceId, value) => {
      if (
        z.strictObject({ version: z.literal(version), method: z.literal('hello') }).safeParse(value)
          .success
      ) {
        return { ok: true, result: journal.hostId }
      }
      return respond(value, deviceId)
    }
  )
  let closing = false
  let requested = false
  const allowed = (device?: string) =>
    !closing &&
    !requested &&
    !authorizing() &&
    (device === undefined ||
      access.phoneAllowed(device) ||
      !!access.current?.devices().some((d) => d.deviceId === device && d.status === 'paired'))
  const delivery = new DeliveryService(journal, runs, routing, allowed)
  function openChat(id: string, settings?: BotSettings) {
    const dir = privateDirectory(join(chats, id))
    return routing.initialize(journal, journal.chats.create(id, folder(dir), settings))
  }
  let lastCall = Date.now()

  async function shutdown() {
    if (closing) {
      return
    }
    closing = true
    rmSync(metadata, { force: true })
    await Promise.all([
      runs.cancelAll(),
      delivery.drain(),
      ...[...accounts.values()].map((a) => a.close()),
      Promise.allSettled(creating),
      transport.stop(),
      access.close()
    ])
    if (socketRoot) {
      rmdirSync(socketRoot)
    }
    journal.close()
    lock.release()
  }

  function networking() {
    if (!access.current) {
      throw new Error('未启用远程连接')
    }
    return access.current
  }

  async function dispatch(value: unknown, device?: string) {
    if (closing || requested) {
      throw new Error('主机正在关闭')
    }
    const parsed = request.safeParse(value)
    if (!parsed.success) {
      throw new Error('无效请求，请核对参数和协议版本')
    }
    const { hostId, command: c } = parsed.data
    lastCall = c.method === 'attention' ? lastCall : Date.now()
    if (hostId !== journal.hostId) {
      throw new Error('执行主机已变更，请重新连接')
    }
    if (device !== undefined && !remoteCommands.safeParse(c).success) {
      throw new Error('请在执行主机本地进行此操作')
    }
    switch (c.method) {
      case 'network': {
        const result = await access.control(c.action)
        if (c.action.kind === 'revoke') {
          journal.queue.revoked(c.action.deviceId)
        }
        return result
      }
      case 'attention':
        return journal.attention()
      case 'browserJob':
        return runs.browser.handle(c.id, c.result)
      case 'integrations':
        return journal.integrations.manage(c.action)
      case 'routing':
        return routing.resolve(journal, c.input, delivery.busy || authorizing())
      case 'impact':
        return journal.links.impact(c.profile, (id) => routing.read(id).profile === c.profile)
      case 'probeProvider':
        return probeProvider(routing.registry, c.input)
      case 'resetRadar':
        return journal.resetRadar.read(c.force)
      case 'tokenHistory':
        return journal.threads.history(c.query)
      case 'accountOverview':
        return routing.overview()
      case 'importOrca': {
        if (authorizing() || (c.renew && busy())) {
          throw new Error('请等待任务和账户授权结束后再试。')
        }
        const summary = routing.importOrca(c.renew, accounts)
        if (summary.imported || summary.updated) {
          journal.capabilitiesChanged()
        }
        return summary
      }
      case 'profiles':
        return routing.registry
          .manage(c.action, accounts, busy())
          .finally(() => journal.capabilitiesChanged())
      case 'account':
        return routing.registry.account(c, accounts, busy())
      case 'planWorktree':
        return planWorktree(journal.projectRoot(c.input.projectId), c.input)
      case 'work':
        return workFiles(journal, c.workspaceId, c.action, () => runs.writing)
      case 'organize':
        if (runs.writing || creating.size) {
          throw new Error('正在写入项目，请稍后重试')
        }
        return journal.organize(c.id, c.action)
      case 'archive':
        if (c.archived && runs.writing) {
          throw new Error('正在保存文件，请稍后归档')
        }
        return journal.archive(c.workspaceId, c.archived)
      case 'createWorktree': {
        const project = journal.projectRoot(c.input.projectId, c.expected.path)
        const work = createWorktree(project, c.input, c.expected).then((path) =>
          routing.initialize(journal, journal.open(folder(path), c.input.projectId))
        )
        creating.add(work)
        try {
          return await work
        } finally {
          creating.delete(work)
        }
      }
      case 'review':
        return runs.review(c.target, device)
      case 'confirm':
        return runs.confirm(c.target, c.stamp, device, () => {
          if (!allowed(device)) {
            throw new Error('连接或设备授权已失效，本次未写入')
          }
        })
      case 'snapshot':
        return delivery.snapshot(c.after, c.known, device !== undefined)
      case 'new':
        return routing.initialize(journal, journal.create(c.workspaceId, c.operationId))
      case 'bot':
        return journal.chats.manage(c.action, openChat)
      case 'deleteChat':
        journal.chats.remove(c.sessionId, c.runId)
        return null
      case 'chat':
        return openChat(c.operationId)
      case 'branchHistory':
        return journal.links.branchHistory(c.sessionId)
      case 'merge':
        return routing.initialize(journal, journal.merge(c.input, c.operationId))
      case 'rename':
        journal.rename(c.entity, c.id, c.title)
        return null
      case 'project':
        return routing.project(journal, c.workspaceId, c.action)
      case 'replyImage':
      case 'files':
        return inspectWorkspaceFiles(journal, c, device)
      case 'deliver':
      case 'send':
        if (authorizing()) {
          throw new Error('待本机登录结束后再发送')
        }
        return c.method === 'send'
          ? delivery.send(c.sessionId, c.operationId, c.prompt, c.citations, device, c.images)
          : delivery.deliver(c.sessionId, c.action, device)
      case 'stop':
        runs.stop(c.runId)
        return null
      case 'decide':
        runs.decide(c.approvalId, c.allow, device)
        return null
      case 'open':
        return routing.initialize(journal, journal.open(folder(c.path), c.projectId))
      case 'offer':
        return networking().offer()
      case 'devices':
        return networking().devices()
      case 'revoke':
        await networking().revoke(c.deviceId)
        journal.queue.revoked(c.deviceId)
        return null
      case 'approve':
        await networking().approve(c.deviceId)
        return null
      case 'shutdown':
        if (busy()) {
          throw new Error('仍有任务或授权在执行，请处理后再关闭')
        }
        requested = true
        setImmediate(() => void shutdown())
        return null
    }
  }

  async function respond(value: unknown, device?: string) {
    try {
      const result = await dispatch(value, device)
      return { ok: true, result }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : '操作失败' }
    }
  }
  const credentials = z.object({ token: z.literal(token) }).passthrough()
  transport.onMessage((raw, reply) => {
    try {
      const { token: _, ...body } = credentials.parse(JSON.parse(raw))
      void respond(body).then((result) => reply(JSON.stringify(result)))
    } catch {
      reply(JSON.stringify({ ok: false, error: '本机请求无效' }))
    }
  })
  try {
    await transport.start()
    const bind = process.env.NEXUS_BIND
    if (!bind && process.env.NEXUS_AUTO_STARTED === '1') {
      setInterval(() => {
        if (busy() || access.enabled) {
          lastCall = Date.now()
        } else if (Date.now() - lastCall > 300_000) {
          void shutdown()
        }
      }, 30_000).unref()
    }
    await access.start()
    const tmp = join(root, `${token}.tmp`)
    writeFileSync(tmp, JSON.stringify({ hostId: journal.hostId, version, token, socket }), {
      mode: 0o600,
      flag: 'wx'
    })
    renameSync(tmp, metadata)
    process.stdout.write(
      `${JSON.stringify({ ready: true, hostId: journal.hostId, port: access.current?.port })}\n`
    )
    process.once('SIGINT', () => void shutdown())
    process.once('SIGTERM', () => void shutdown())
  } catch (error) {
    await shutdown()
    throw error
  }
}

serve().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Nexus Host 启动失败'}\n`)
  process.exitCode = 1
})

import { randomBytes, randomUUID } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  rmdirSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { setImmediate } from 'node:timers'
import { z } from 'zod'
import { metadata, root } from '../../client/local'
import { remoteCommands, request, version } from '../../protocol'
import { acquireOrcadInstanceLock, UnixSocketTransport } from '../adapters/orca/runtime'
import { Journal } from '../storage/journal'
import { Runs, folder } from '../domains/runs'
import { inspectFiles } from '../domains/files'
import { Account } from '../domains/account'
import { planWorktree, createWorktree } from '../domains/worktree'
import type { startRemote } from '../../remote'

function privateDirectory(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 })
  if (!lstatSync(path).isDirectory()) {
    throw new Error('Nexus 数据目录不能是符号链接')
  }
}
async function serve() {
  process.umask(0o077)
  privateDirectory(root)
  const lock = acquireOrcadInstanceLock(root, {
    version: () => 'nexus-m1',
    onExclusivityLost: () => process.exit(1)
  })
  const home = join(root, 'codex')
  privateDirectory(home)
  const chats = join(root, 'chats')
  privateDirectory(chats)
  const dbFile = join(root, 'nexus.sqlite')
  if (existsSync(dbFile) && !lstatSync(dbFile).isFile()) {
    throw new Error('无效数据库路径')
  }
  const journal = new Journal(dbFile)
  const runs = new Runs(journal, home)
  const account = new Account(home)
  const creating = new Set<Promise<string>>()
  const busy = () => runs.busy || creating.size > 0 || account.pending
  const token = randomBytes(32).toString('hex')
  const windows = process.platform === 'win32'
  const socketRoot = windows ? null : mkdtempSync('/tmp/nexus-')
  const socket = socketRoot ? join(socketRoot, 'rpc') : `\\\\.\\pipe\\nexus-${randomUUID()}`
  const transport = new UnixSocketTransport({
    endpoint: socket,
    kind: windows ? 'named-pipe' : 'unix'
  })
  let remote: Awaited<ReturnType<typeof startRemote>> | undefined
  let closing = false
  let requested = false
  let lastCall = Date.now()

  async function shutdown() {
    if (closing) {
      return
    }
    closing = true
    rmSync(metadata, { force: true })
    await Promise.all([
      runs.cancelAll(),
      account.close(),
      Promise.allSettled(creating),
      transport.stop(),
      remote?.close()
    ])
    if (socketRoot) {
      rmdirSync(socketRoot)
    }
    journal.close()
    lock.release()
  }

  function networking() {
    if (!remote) {
      throw new Error('未启用远程连接')
    }
    return remote
  }

  async function dispatch(value: unknown, device?: string) {
    if (closing || requested) {
      throw new Error('主机正在关闭')
    }
    lastCall = Date.now()
    const parsed = request.safeParse(value)
    if (!parsed.success) {
      throw new Error('无效请求，请核对参数和协议版本')
    }
    const { hostId, command: c } = parsed.data
    if (hostId !== journal.hostId) {
      throw new Error('执行主机已变更，请重新连接')
    }
    if (device !== undefined && !remoteCommands.safeParse(c).success) {
      throw new Error('请在执行主机本地进行此操作')
    }
    switch (c.method) {
      case 'account':
        if (c.action === 'login' && runs.busy) {
          throw new Error('请等待本机任务结束后再登录')
        }
        return account.run(c.action)
      case 'planWorktree':
        return planWorktree(journal.projectRoot(c.input.projectId), c.input)
      case 'createWorktree': {
        const project = journal.projectRoot(c.input.projectId, c.expected.path)
        const work = createWorktree(project, c.input, c.expected).then((path) =>
          journal.open(folder(path), c.input.projectId)
        )
        creating.add(work)
        try {
          return await work
        } finally {
          creating.delete(work)
        }
      }
      case 'review':
        return runs.review(c.target)
      case 'confirm':
        return runs.confirm(c.target, c.stamp)
      case 'snapshot':
        return journal.snapshot(c.after, c.known)
      case 'new':
        return journal.create(c.workspaceId, c.operationId)
      case 'chat': {
        const dir = join(chats, c.operationId)
        privateDirectory(dir)
        return journal.chat(c.operationId, folder(dir))
      }
      case 'merge':
        return journal.merge(c.input, c.operationId)
      case 'rename':
        journal.rename(c.entity, c.id, c.title)
        return null
      case 'files': {
        const path = journal.fileRoot(c.workspaceId)
        if (folder(path) !== path) {
          throw new Error('工作目录已改变，请核对后重新打开')
        }
        return inspectFiles(path, c.query)
      }
      case 'send':
        if (account.pending) {
          throw new Error('待本机登录结束后再发送')
        }
        return runs.send(c.sessionId, c.operationId, c.prompt, device === undefined)
      case 'stop':
        runs.stop(c.runId)
        return null
      case 'decide':
        runs.decide(c.approvalId, c.allow)
        return null
      case 'open':
        return journal.open(folder(c.path), c.projectId)
      case 'offer':
        return networking().offer()
      case 'devices':
        return networking().devices()
      case 'revoke':
        await networking().revoke(c.deviceId)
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
        if (busy()) {
          lastCall = Date.now()
        } else if (Date.now() - lastCall > 300_000) {
          void shutdown()
        }
      }, 30_000).unref()
    }
    if (bind) {
      const { startRemote } = await import('../../remote')
      remote = await startRemote({
        root,
        bind,
        port: Number(process.env.NEXUS_PORT || 0),
        dispatch: async (deviceId, value) => {
          if (
            z
              .strictObject({ version: z.literal(version), method: z.literal('hello') })
              .safeParse(value).success
          ) {
            return { ok: true, result: journal.hostId }
          }
          return respond(value, deviceId)
        }
      })
    }
    const tmp = join(root, `${token}.tmp`)
    writeFileSync(tmp, JSON.stringify({ hostId: journal.hostId, version, token, socket }), {
      mode: 0o600,
      flag: 'wx'
    })
    renameSync(tmp, metadata)
    process.stdout.write(
      `${JSON.stringify({ ready: true, hostId: journal.hostId, port: remote?.port })}\n`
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

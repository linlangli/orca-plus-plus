import { codexBotId } from '../../protocol/bots'
import { configureWindow, windowFrame } from './window-policy'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { routeRequest, routeState } from '../../protocol/routing'
import { delivery } from '../../protocol/delivery'
import { citations } from '../../protocol/citations'
import { attentionSchema } from '../../protocol/attention'
import { accountState, accountAction, deviceLoginUrl } from '../../protocol/account'
import { worktreeInput, worktreePlan } from '../../protocol/worktree'
import { reviewTarget, editReview, reviewResult } from '../../protocol/edits'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { spawnProcess } from '@orca/process-host'
import { connectPeer, peers } from '../../client/peers'
import { home, local, localEndpoint } from '../../client/local'
import { entity, snapshotSchema, type Command } from '../../protocol'
import { fileQuery, fileResult } from '../../protocol/files'
import { mergeInput } from '../../protocol/merge'

const hidden = process.env.ORCA_BACKGROUND_LAUNCH === '1'
if (hidden && process.platform === 'darwin') {
  app.setActivationPolicy('prohibited')
}
const data = join(home, 'desktop-v1')
mkdirSync(data, { recursive: true, mode: 0o700 })
app.setName('Nexus')
app.setPath('userData', data)
app.setPath('sessionData', data)

async function connectHost() {
  async function connect() {
    const target = localEndpoint()
    await local({ method: 'snapshot', after: Number.MAX_SAFE_INTEGER }, target)
    return { hostId: target.hostId, call: (command: Command) => local(command, target) }
  }
  try {
    return await connect()
  } catch {
    const runtime = join(
      __dirname,
      '../runtime',
      process.platform === 'win32' ? 'node.exe' : 'node'
    )
    const program = existsSync(runtime) ? runtime : process.env.npm_node_execpath
    if (!program) {
      throw new Error('请先运行 pnpm --filter nexus package:host')
    }
    const child = spawnProcess({
      program,
      args: [join(__dirname, '../host.mjs')],
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, NEXUS_HOME: home, NEXUS_AUTO_STARTED: '1' }
    })
    let failure: Error | undefined
    child.once('error', (error) => {
      failure = error
    })
    child.unref()
    const deadline = Date.now() + 10000
    while (Date.now() < deadline) {
      await delay(100)
      if (failure) {
        throw failure
      }
      try {
        return await connect()
      } catch {
        continue
      }
    }
    throw new Error('无法连接 Nexus Host，请检查主机进程和数据目录')
  }
}

async function open() {
  const file = join(__dirname, '../renderer/index.html')
  const win = new BrowserWindow({
    ...windowFrame,
    show: !hidden,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  })
  configureWindow(win)
  type Connection = Awaited<ReturnType<typeof connectHost>>
  const connections = new Map<string, Promise<Connection>>()
  function connection(name: unknown) {
    if (typeof name !== 'string') {
      throw new Error('请先选择设备')
    }
    let promise = connections.get(name)
    if (!promise) {
      promise = (name ? connectPeer(name) : connectHost()).catch((error) => {
        connections.delete(name)
        throw error
      })
      connections.set(name, promise)
    }
    return promise
  }
  async function request(name: unknown, command: Command) {
    const client = await connection(name)
    try {
      return await client.call(command)
    } catch (error) {
      if (
        (command.method === 'snapshot' || command.method === 'attention') &&
        typeof name === 'string'
      ) {
        connections.delete(name)
      }
      throw error
    }
  }
  function handle(channel: string, run: (...args: unknown[]) => Promise<unknown>) {
    ipcMain.handle(`nexus:${channel}`, (event, ...args: unknown[]) => {
      if (
        event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url !== pathToFileURL(file).href
      ) {
        throw new Error('无权访问主机')
      }
      return run(...args)
    })
  }
  handle('hosts', async () => peers())
  handle('attention', async (name) => {
    const target = name === '' ? localEndpoint() : await connection(name)
    const result = attentionSchema.parse(
      await ('socket' in target
        ? local({ method: 'attention' }, target)
        : request(name, { method: 'attention' }))
    )
    if (result.hostId !== target.hostId) {
      throw new Error('主机标识不匹配')
    }
    return result
  })
  function localOnly(name: unknown) {
    if (name !== '') {
      throw new Error('此操作仅允许在执行主机本地完成')
    }
    return name
  }
  handle('routing', async (name, input) =>
    routeState.parse(
      await request(localOnly(name), { method: 'routing', input: routeRequest.parse(input) })
    )
  )
  handle('account', async (name, action) =>
    accountState.parse(
      await request(localOnly(name), { method: 'account', action: accountAction.parse(action) })
    )
  )
  handle('openLogin', async (name) => {
    const data = accountState.parse(
      await request(localOnly(name), { method: 'account', action: 'status' })
    )
    if (data.status !== 'pending' || data.url !== deviceLoginUrl) {
      throw new Error('登录请求已失效，请重新登录')
    }
    await shell.openExternal(deviceLoginUrl)
  })
  handle('planWorktree', async (name, input) =>
    worktreePlan.parse(
      await request(localOnly(name), { method: 'planWorktree', input: worktreeInput.parse(input) })
    )
  )
  handle('archive', async (name, id, archived) => {
    if (typeof archived !== 'boolean') {
      throw new Error('无效归档状态')
    }
    return request(localOnly(name), { method: 'archive', workspaceId: String(id), archived })
  })
  handle('createWorktree', async (name, input, expected) =>
    request(localOnly(name), {
      method: 'createWorktree',
      input: worktreeInput.parse(input),
      expected: worktreePlan.parse(expected)
    })
  )
  handle('review', async (name, target) =>
    editReview.parse(await request(name, { method: 'review', target: reviewTarget.parse(target) }))
  )
  handle('confirm', async (name, target, stamp) =>
    reviewResult.parse(
      await request(name, {
        method: 'confirm',
        target: reviewTarget.parse(target),
        stamp: String(stamp)
      })
    )
  )
  handle('snapshot', async (name, after, expected, known) => {
    const { hostId } = await connection(name)
    const result = await request(name, {
      method: 'snapshot',
      known: expected === hostId && typeof known === 'string' ? known : undefined,
      after: expected === hostId && typeof after === 'number' ? after : 0
    })
    if (result === null && known) {
      return null
    }
    const parsed = snapshotSchema.safeParse(result)
    if (!parsed.success) {
      throw new Error('主机数据不兼容，请确认两端版本一致并重启 Nexus 执行主机')
    }
    const snapshot = parsed.data
    if (snapshot.hostId !== hostId) {
      throw new Error('主机标识不匹配')
    }
    return snapshot
  })
  handle('folder', async (name, projectId) => {
    localOnly(name)
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      properties: ['openDirectory']
    })
    return canceled
      ? null
      : request(name, {
          method: 'open',
          path: filePaths[0],
          projectId: typeof projectId === 'string' ? projectId : undefined
        })
  })
  handle('deleteChat', async (name, id, runId) =>
    request(name, {
      method: 'deleteChat',
      sessionId: String(id),
      runId: runId === null ? null : String(runId)
    })
  )
  handle('chat', async (name, bot) =>
    request(name, { method: 'chat', operationId: bot === 'codex' ? codexBotId : randomUUID() })
  )
  handle('merge', async (name, input) =>
    request(name, { method: 'merge', input: mergeInput.parse(input), operationId: randomUUID() })
  )
  handle('rename', async (name, kind, id, title) =>
    request(name, {
      method: 'rename',
      entity: entity.parse(kind),
      id: String(id),
      title: String(title)
    })
  )
  handle('files', async (name, id, query) => {
    localOnly(name)
    return fileResult.parse(
      await request(name, {
        method: 'files',
        workspaceId: String(id),
        query: fileQuery.parse(query)
      })
    )
  })
  handle('new', async (name, id) =>
    request(name, { method: 'new', workspaceId: String(id), operationId: randomUUID() })
  )
  handle('deliver', async (name, sessionId, action) =>
    request(name, {
      method: 'deliver',
      sessionId: String(sessionId),
      action: delivery.parse(action)
    })
  )
  handle('send', async (name, sessionId, prompt, refs, id) => {
    await request(name, {
      method: 'send',
      sessionId: String(sessionId),
      prompt: String(prompt),
      citations: citations.optional().parse(refs),
      operationId: typeof id === 'string' ? id : randomUUID()
    })
  })
  handle('stop', async (name, id) => {
    await request(name, { method: 'stop', runId: String(id) })
  })
  handle('decide', async (name, id, allow) => {
    await request(name, { method: 'decide', approvalId: String(id), allow: allow === true })
  })
  await win.loadFile(file)
}
app.on('window-all-closed', () => app.quit())
app
  .whenReady()
  .then(open)
  .catch((error) => {
    process.stderr.write(`${String(error)}\n`)
    app.exit(1)
  })

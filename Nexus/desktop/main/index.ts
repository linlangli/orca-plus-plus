import { localIdentity } from './local-identity'
import { registerUsage } from './reset-monitor'
import { decision } from '../../protocol/questions'
import { importAccounts } from './import-accounts'
import { accountProxy } from './account-proxy'
import { computer } from './computers'
import { hostConnections, localOnly } from './host-connections'
import { desktopBrowser } from './browser-actions'
import { workspaceTools } from './workspace-tools'
import { isolatePreview } from './preview-policy'
import { integrationAction } from '../../protocol/integrations'
import { botAction, codexBotId } from '../../protocol/bots'
import { configureWindow, windowFrame } from './window-policy'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import * as profiles from '../../protocol/profiles'
import { routeRequest, routeState } from '../../protocol/routing'
import { delivery } from '../../protocol/delivery'
import { citations } from '../../protocol/citations'
import { accountState, accountAction } from '../../protocol/account'
import { worktreeInput, worktreePlan } from '../../protocol/worktree'
import { reviewTarget, editReview, reviewResult } from '../../protocol/edits'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { home } from '../../client/local'
import { impact, imageInputs, entity } from '../../protocol'
import { workAction, workResult } from '../../protocol/workbench'
import { libraryAction } from '../../protocol/library'
import { projectAction } from '../../protocol/project'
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

async function open() {
  const file = join(__dirname, '../renderer/index.html')
  const win = new BrowserWindow({
    ...windowFrame,
    show: !hidden,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true,
      sandbox: true
    }
  })
  configureWindow(win)
  isolatePreview(win)
  const { manager, connection, request, ...services } = hostConnections()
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
  handle('identity', localIdentity)
  handle('copyPairingLink', services.copyPairingLink)
  handle('setupServe', services.setupServe)
  handle('computer', (alias) => computer(String(alias)))
  handle('network', services.network)
  handle('hosts', async () => manager.list())
  handle('managePeer', (input) => manager.run(input))
  handle('attention', services.attention)
  registerUsage(win, request, handle)
  handle('routing', async (name, input) =>
    routeState.parse(
      await request(localOnly(name), { method: 'routing', input: routeRequest.parse(input) })
    )
  )
  handle('impact', async (name, id) =>
    impact.parse(
      await request(localOnly(name), { method: 'impact', profile: profiles.profileId.parse(id) })
    )
  )
  handle('probeProvider', async (name, input) => {
    const parsed = profiles.providerProbe.safeParse(input)
    if (!parsed.success) {
      throw new Error('请检查地址、密钥和模型 ID，外部地址需使用 HTTPS')
    }
    return profiles.modelId
      .array()
      .parse(await request(localOnly(name), { method: 'probeProvider', input: parsed.data }))
  })
  handle('proxy', (name, action) => {
    localOnly(name)
    return accountProxy(action)
  })
  handle('accountOverview', async (name) =>
    profiles.accountOverview.parse(await request(localOnly(name), { method: 'accountOverview' }))
  )
  handle('importOrca', (name, renew) => {
    const target = localOnly(name)
    return importAccounts(
      (command) => request(target, command),
      profiles.profileId.optional().parse(renew)
    )
  })
  handle('profiles', async (name, action) => {
    const parsed = profiles.profileAction.safeParse(action)
    if (!parsed.success) {
      throw new Error('请检查账户名称、模型 ID 和接口地址，外部地址需使用 HTTPS')
    }
    return profiles.profileInfo
      .array()
      .parse(await request(localOnly(name), { method: 'profiles', action: parsed.data }))
  })
  handle('account', async (name, action, profile, answer) =>
    accountState.parse(
      await request(localOnly(name), {
        method: 'account',
        action: accountAction.parse(action),
        answer: typeof answer === 'string' ? answer : undefined,
        profile: profiles.profileId.optional().parse(profile)
      })
    )
  )
  handle('openLogin', async (name, profile) => {
    const data = accountState.parse(
      await request(localOnly(name), {
        method: 'account',
        action: 'status',
        profile: profiles.profileId.optional().parse(profile)
      })
    )
    if (data.status !== 'pending' || !data.url) {
      throw new Error('登录请求已失效，请重新登录')
    }
    await shell.openExternal(data.url)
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
  const { snapshotFor, terminal, replyImage } = workspaceTools(win, connection, request)
  handle('snapshot', snapshotFor)
  handle('runBrowser', desktopBrowser(win, request, hidden))
  handle('replyImage', replyImage)
  handle('terminal', async (name, id, input) => {
    if (
      name !== '' &&
      !(typeof input === 'object' && input && 'kind' in input && input.kind === 'consumed')
    ) {
      localOnly(name)
    }
    return terminal(id, input)
  })
  async function directory(name: unknown) {
    localOnly(name)
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      properties: ['openDirectory']
    })
    return canceled ? null : filePaths[0]
  }
  handle('directory', directory)
  handle('folder', async (name, projectId) => {
    const path = await directory(name)
    return !path
      ? null
      : request(name, {
          method: 'open',
          path,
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
  handle('integrations', async (name, action) =>
    request(localOnly(name), { method: 'integrations', action: integrationAction.parse(action) })
  )
  handle('bot', async (name, input) =>
    request(localOnly(name), { method: 'bot', action: botAction.parse(input) })
  )
  handle('chat', async (name, bot) =>
    request(name, { method: 'chat', operationId: bot === 'codex' ? codexBotId : randomUUID() })
  )
  handle('branchHistory', async (name, id) =>
    request(name, { method: 'branchHistory', sessionId: String(id) })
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
  handle('work', async (name, id, action) =>
    workResult.parse(
      await request(localOnly(name), {
        method: 'work',
        workspaceId: String(id),
        action: workAction.parse(action)
      })
    )
  )
  handle('organize', (name, id, action) =>
    request(localOnly(name), {
      method: 'organize',
      id: String(id),
      action: libraryAction.parse(action)
    })
  )
  handle('project', (name, id, action) =>
    request(localOnly(name), {
      method: 'project',
      workspaceId: String(id),
      action: projectAction.parse(action)
    })
  )
  handle('files', async (name, id, query) => {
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
  handle('send', async (name, sessionId, prompt, refs, id, images) => {
    await request(name, {
      method: 'send',
      sessionId: String(sessionId),
      prompt: String(prompt),
      images: imageInputs.optional().parse(images),
      citations: citations.optional().parse(refs),
      operationId: typeof id === 'string' ? id : randomUUID()
    })
  })
  handle('stop', (name, id) => request(name, { method: 'stop', runId: String(id) }))
  handle('decide', async (name, id, allow) => {
    await request(name, { method: 'decide', approvalId: String(id), allow: decision.parse(allow) })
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

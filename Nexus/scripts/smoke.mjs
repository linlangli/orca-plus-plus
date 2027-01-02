import assert from 'node:assert/strict'
import { verifyEdits, verifyFileLifecycle } from './edit-smoke.mjs'
import { verifyDelivery } from './delivery-smoke.mjs'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runProcess, spawnProcess } from '../out/process.mjs'
import { server, inputs, toolsets } from './loopback-responses.mjs'

const build = resolve(import.meta.dirname, '../out')
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'nexus-smoke-')))
const out = join(dir, 'release')
const binary = join(out, 'runtime', process.platform === 'win32' ? 'node.exe' : 'node')
const program = existsSync(join(build, 'runtime')) ? binary : process.execPath
const profile = join(dir, 'profile')
const codex = join(profile, 'host-v1', 'codex')
const workspace = join(dir, 'workspace')
const alias = join(dir, 'alias')
const second = join(dir, 'other')
const env = {
  ...process.env,
  NEXUS_HOME: profile,
  NEXUS_BIND: '127.0.0.1',
  NEXUS_PORT: '0',
  ORCA_BACKGROUND_LAUNCH: '1'
}
delete env.NEXUS_PEER
const controller = { ...env, NEXUS_HOME: join(dir, 'client') }
const remote = { ...controller, NEXUS_PEER: 'B' }
let host
let exit
async function start() {
  host = spawnProcess({ program, cwd: out, args: [join(out, 'host.mjs')], env, stdio: 'pipe' })
  host.stderr.pipe(process.stderr, { end: false })
  exit = once(host, 'exit')
  return Promise.race([
    once(host.stdout, 'data').then(([line]) => JSON.parse(line)),
    exit.then(() => {
      throw new Error('Host exited before ready')
    })
  ])
}
async function command(environment, args, input) {
  const { code, stdout, stderr } = await runProcess({
    program,
    cwd: out,
    args: [join(out, 'cli.mjs'), ...args],
    env: environment,
    input,
    timeoutMs: 15000
  })
  if (code !== 0) {
    throw new Error(stderr || 'command failed')
  }
  return args[0] === 'offer' ? stdout.trim() : JSON.parse(stdout)
}
async function local(...args) {
  const result = await command(env, args)
  if (args[0] === 'new' || args[0] === 'createWorktree') {
    // Approval scenarios explicitly use managed edits in the isolated test profile.
    const file = join(profile, 'host-v1', 'routes', `${result}.json`)
    const route = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(route.fullAccess, true)
    writeFileSync(file, JSON.stringify({ ...route, fullAccess: false }))
  }
  return result
}
const peer = (...args) => command(remote, args)
async function fullHistory(after = 0) {
  const events = []
  let page
  do {
    page = await local('snapshot', String(events.at(-1)?.sequence ?? after))
    events.push(...page.events)
  } while (page.hasMore)
  return events
}
async function until(sessionId, condition) {
  const deadline = Date.now() + 25000
  let state
  do {
    state = await local('snapshot')
    const session = state.sessions.find((s) => s.id === sessionId)
    if (condition(session)) {
      return state
    }
    if (session.status === 'failed') {
      break
    }
  } while (Date.now() < deadline)
  throw new Error(`unexpected session state ${JSON.stringify(state)}`)
}
const settled = (s) => s.status === 'idle'
async function shutdown() {
  await local('shutdown')
  const [code] = await exit
  assert.equal(code, 0)
}

try {
  for (const name of ['modules', 'host.mjs', 'cli.mjs', 'runtime', 'ripgrep']) {
    if (name === 'runtime' && !existsSync(join(build, name))) {
      continue
    }
    cpSync(join(build, name), join(out, name), { recursive: true })
  }
  console.log('Runtime', (await runProcess({ program, args: ['--version'], env })).stdout.trim())
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  mkdirSync(codex, { recursive: true, mode: 0o700 })
  writeFileSync(
    join(codex, 'config.toml'),
    [
      'model_provider="loopback"',
      'model="test-model"',
      '[model_providers.loopback]',
      'name="loopback"',
      `base_url="http://127.0.0.1:${server.address().port}/v1"`,
      'wire_api="responses"',
      'requires_openai_auth=false'
    ].join('\n')
  )
  mkdirSync(workspace)
  mkdirSync(second)
  symlinkSync(workspace, alias, process.platform === 'win32' ? 'junction' : 'dir')
  const { hostId, port } = await start()
  env.NEXUS_PORT = String(port)
  const race = await runProcess({
    program,
    cwd: out,
    args: [join(out, 'host.mjs')],
    env,
    timeoutMs: 4000
  })
  assert.equal(race.timedOut, false)
  assert.notEqual(race.code, 0)
  const a = await local('open', workspace)
  assert.equal(await local('open', alias), a)
  const project = (await local('snapshot')).projects[0].id
  await local('open', second, project)
  const state = await local('snapshot')
  assert.equal(state.hostId, hostId)
  assert.equal(state.workspaces.length, 2)
  assert.deepEqual(
    state.workspaces.map((w) => w.projectId),
    [project, project]
  )
  const b = await local('new', state.workspaces[0].id)
  assert.notEqual(a, b)
  console.log('PASS  exclusive host, folder aliases, shared workspace, two sessions')
  const invitation = await local('offer')
  const device = await command(controller, ['pair', 'B'], invitation)
  await assert.rejects(peer('snapshot'))
  const pending = await local('devices')
  assert.equal(pending[0].code, device.code)
  await local('approve', device.deviceId)
  assert.equal((await peer('snapshot')).hostId, hostId)
  await assert.rejects(peer('open', dir))
  assert.equal((await local('account')).status, 'external')
  await assert.rejects(peer('account'), /本地/)
  const treeInput = JSON.stringify({
    projectId: project,
    name: 'scratch',
    kind: 'git',
    branch: 'nexus/scratch'
  })
  await assert.rejects(local('planWorktree', treeInput), /Git/)
  for (const args of [
    ['init', '--quiet'],
    [
      '-c',
      'user.name=Nexus',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '--allow-empty',
      '-qm',
      'Initial'
    ]
  ]) {
    const result = await runProcess({
      program: 'git',
      cwd: workspace,
      args,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        HOME: dir,
        GIT_CONFIG_NOSYSTEM: '1',
        XDG_CONFIG_HOME: dir
      },
      timeoutMs: 10000
    })
    assert.equal(result.code, 0, result.stderr)
  }
  const treePlan = JSON.stringify(await local('planWorktree', treeInput))
  await assert.rejects(peer('createWorktree', treeInput, treePlan), /本地/)
  const scratch = await local('createWorktree', treeInput, treePlan)
  await assert.rejects(local('createWorktree', treeInput, treePlan))
  writeFileSync(join(workspace, 'example.md'), 'local content')
  const searchFile = [
    'files',
    state.workspaces[0].id,
    JSON.stringify({ kind: 'search', query: 'example' })
  ]
  assert.deepEqual((await local(...searchFile)).paths, ['example.md'])
  await assert.rejects(peer(...searchFile), /项目协作/)
  const op = randomUUID()
  assert.equal(await peer('send', a, 'alpha-only', op), op)
  assert.equal(await local('send', a, 'alpha-only', op), op)
  await assert.rejects(local('send', a, 'different', op))
  const first = await until(a, settled)
  assert.equal(
    first.events
      .filter((e) => e.type === 'delta')
      .map((e) => e.text)
      .join(''),
    'reply-1'
  )
  assert.equal(inputs.length, 1)
  await local('send', b, 'beta-only')
  await until(b, settled)
  assert(!inputs[1].includes('alpha-only'))
  assert(inputs[1].includes('beta-only'))
  console.log('PASS  approved remote send, request deduplication, isolated Codex threads')
  const parallel = await local('send', b, 'parallel-commands')
  const approval = await until(b, (s) => s.status === 'approval')
  const id = approval.sessions.find((s) => s.id === b).approvalId
  const choices = await Promise.allSettled([
    local('decide', id, 'deny'),
    peer('decide', id, 'deny')
  ])
  assert.equal(choices.filter((c) => c.status === 'fulfilled').length, 1)
  const next = await until(b, (s) => s.status === 'approval' || settled(s))
  const secondApproval = next.sessions.find((s) => s.id === b).approvalId
  assert(
    secondApproval && secondApproval !== id,
    'The second command must wait for its own decision'
  )
  await local('decide', secondApproval, 'allow')
  const history = await until(b, settled)
  const events = history.events.filter((e) => e.runId === parallel)
  const decisions = events.filter((e) => e.type === 'decision').map((e) => e.toolStep)
  assert.equal(decisions.length, 2)
  assert.equal(new Set(decisions).size, 2)
  for (const step of decisions) {
    const records = events.filter((e) => e.toolStep === step)
    const command = records.find((e) => e.toolPhase === 'started').text.split('\n')[0]
    assert(records.find((e) => e.type === 'approval').text.endsWith(command.split(' · ')[1]))
    const status = records.find((e) => e.toolPhase === 'completed').text
    assert.match(status, step === decisions[0] ? /^已拒绝/ : /^完成/)
  }
  const sources = [a, b].map((id) => ({
    id,
    sequence: history.events.findLast((e) => e.sessionId === id).sequence
  }))
  const input = { workspaceId: state.workspaces[0].id, title: 'combined', mode: 'full', sources }
  const mergeId = randomUUID()
  assert.equal(await peer('merge', JSON.stringify(input), mergeId), mergeId)
  await assert.rejects(
    local('merge', JSON.stringify({ ...input, workspaceId: state.workspaces[1].id }))
  )
  await verifyEdits({
    local,
    peer,
    workspace,
    workspaceId: state.workspaces[0].id,
    until,
    restart: async () => {
      await shutdown()
      await start()
    }
  })
  await verifyFileLifecycle({
    local,
    peer,
    session: scratch,
    path: join(dir, 'scratch', 'note.md'),
    until
  })
  assert.equal((await peer('snapshot')).hostId, hostId)
  await verifyDelivery({
    local,
    peer,
    workspace,
    workspaceId: state.workspaces[0].id,
    hostId,
    inputs,
    until,
    fullHistory,
    restart: async () => {
      await shutdown()
      await start()
    },
    revoke: () => local('revoke', device.deviceId)
  })
  await assert.rejects(peer('snapshot'))
  console.log('PASS  real command approval, dual-client race, revocation')
  await shutdown()
  assert.equal((await start()).hostId, hostId)
  await local('send', a, 'resume-here')
  await until(a, settled)
  assert(inputs.at(-1).includes('alpha-only'))
  assert(!inputs.at(-1).includes('beta-only'))
  const cursor = history.events.at(-1).sequence
  assert.deepEqual(
    await fullHistory(cursor),
    (await fullHistory()).filter((e) => e.sequence > cursor)
  )
  assert.equal(await local('merge', JSON.stringify(input), mergeId), mergeId)
  await local('send', mergeId, 'continue-here')
  const merged = await until(mergeId, settled)
  assert.equal(merged.sessions.find((s) => s.id === mergeId).title, 'combined')
  assert(inputs.at(-1).includes('alpha-only') && inputs.at(-1).includes('beta-only'))
  assert(!inputs.at(-1).includes('resume-here'))
  const allEvents = await fullHistory()
  assert.deepEqual(
    allEvents.filter((e) => e.type === 'decision' && e.sessionId === mergeId),
    []
  )
  assert.equal(allEvents.filter((e) => e.type === 'decision' && e.sessionId === b).length, 2)
  const chat = await local('chat')
  await local('rename', 'session', chat, 'standalone')
  await local('send', chat, 'hello-chat')
  const chats = await until(chat, settled)
  assert.equal(chats.sessions.find((s) => s.id === chat).title, 'standalone')
  assert(!inputs.at(-1).includes('alpha-only') && !inputs.at(-1).includes(workspace))
  assert(!toolsets.at(-1).some((name) => ['shell_command', 'exec_command', 'shell'].includes(name)))
  await assert.rejects(local('files', chat, JSON.stringify({ kind: 'list' })))
  console.log('PASS  grouped folders, local file boundary, frozen merge and isolated Chat')
  const running = await local('send', b, 'interrupt-this-turn')
  await until(b, () => inputs.at(-1).includes('interrupt-this-turn'))
  await assert.rejects(local('shutdown'))
  await local('stop', running)
  await until(b, (s) => s.status === 'stopped')
  await shutdown()
  console.log('PASS  persistent identity, restart/resume, replay cursor and stop')
} finally {
  if (host && host.exitCode === null && host.signalCode === null) {
    const stopped = once(host, 'exit')
    host.kill()
    await stopped
  }
  server.close()
  server.closeAllConnections()
  rmSync(dir, { recursive: true, force: true })
}

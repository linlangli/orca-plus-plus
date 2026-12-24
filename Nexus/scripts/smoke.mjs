import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runProcess, spawnProcess } from '@orca/process-host'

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
let requests = 0
const inputs = []
const server = createServer(async (req, res) => {
  if (!req.url.includes('responses')) {
    res.writeHead(404)
    res.end()
    return
  }
  let raw = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    raw += chunk
  }
  const body = JSON.parse(raw)
  const input = JSON.stringify(body.input)
  inputs.push(input)
  const n = ++requests
  if (input.includes('interrupt-this-turn')) {
    return
  }
  const response = {
    id: `resp_${n}`,
    object: 'response',
    status: 'in_progress',
    output: [],
    model: 'test-model'
  }
  let item = {
    id: `msg_${n}`,
    type: 'message',
    role: 'assistant',
    content: [{ type: 'output_text', text: `reply-${n}` }]
  }
  if (input.includes('ask-before-exec') && !input.includes('function_call_output')) {
    const tools = body.tools.map((t) => t.name)
    const name = tools.includes('exec_command') ? 'exec_command' : 'shell_command'
    const args = name === 'exec_command' ? { cmd: 'node --version' } : { command: 'node --version' }
    item = {
      id: `fc_${n}`,
      call_id: `call_${n}`,
      type: 'function_call',
      name,
      arguments: JSON.stringify(args)
    }
  }
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const event = (type, obj) =>
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...obj })}\n\n`)
  event('response.created', { response })
  event('response.output_item.added', {
    item: item.type === 'message' ? { ...item, content: [] } : item,
    output_index: 0
  })
  if (item.type === 'message') {
    event('response.output_text.delta', {
      delta: item.content[0].text,
      item_id: item.id,
      output_index: 0,
      content_index: 0
    })
  }
  event('response.output_item.done', { item, output_index: 0 })
  event('response.completed', {
    response: {
      ...response,
      status: 'completed',
      output: [item],
      usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 }
    }
  })
  res.end()
})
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
const local = (...args) => command(env, args)
const peer = (...args) => command(remote, args)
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
  for (const name of ['modules', 'host.mjs', 'cli.mjs', 'runtime']) {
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
  const { hostId } = await start()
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
  await local('open', second)
  const state = await local('snapshot')
  assert.equal(state.hostId, hostId)
  assert.equal(state.workspaces.length, 2)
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
  assert.equal(requests, 1)
  await local('send', b, 'beta-only')
  await until(b, settled)
  assert(!inputs[1].includes('alpha-only'))
  assert(inputs[1].includes('beta-only'))
  console.log('PASS  approved remote send, request deduplication, isolated Codex threads')
  await local('send', b, 'ask-before-exec')
  const approval = await until(b, (s) => s.status === 'approval')
  const id = approval.sessions.find((s) => s.id === b).approvalId
  const choices = await Promise.allSettled([
    local('decide', id, 'deny'),
    peer('decide', id, 'deny')
  ])
  assert.equal(choices.filter((c) => c.status === 'fulfilled').length, 1)
  const history = await until(b, settled)
  assert.equal(history.events.filter((e) => e.type === 'decision').length, 1)
  await local('revoke', device.deviceId)
  await assert.rejects(peer('snapshot'))
  console.log('PASS  real command approval, dual-client race, revocation')
  await shutdown()
  assert.equal((await start()).hostId, hostId)
  await local('send', a, 'resume-here')
  const latest = await until(a, settled)
  assert(inputs.at(-1).includes('alpha-only'))
  assert(!inputs.at(-1).includes('beta-only'))
  const cursor = history.events.at(-1).sequence
  assert.deepEqual(
    (await local('snapshot', String(cursor))).events,
    latest.events.filter((e) => e.sequence > cursor)
  )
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

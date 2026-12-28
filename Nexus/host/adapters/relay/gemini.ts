import { agentFailure } from '../orca/agent-failure'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { spawnProcess } from '../../../core/packages/process-host/src/run-process'
import { forceTerminateProcessTree } from '../../../core/packages/process-host/src/process-tree-termination'
import { createProviderRecordReader } from '../../../core/main/provider-process/provider-record-reader'
import { readRecord } from '../../../core/main/codex/app-server/codex-item-field-readers'
import { codexEnvironment } from '../orca/codex-stdio'
import type { AgentInput } from '../orca/agent-input'

export async function runGemini(input: AgentInput) {
  input.signal.throwIfAborted()
  if (!input.model || !input.endpoint || !input.key) {
    throw new Error('请选择 Gemini 模型')
  }
  if (input.images?.length) {
    throw new Error('Gemini CLI 暂不支持附件图片，请切换执行器')
  }
  const dir = join(input.home, 'gemini-cli')
  mkdirSync(join(dir, '.gemini'), { recursive: true, mode: 0o700 })
  const policy = join(dir, 'policy.toml')
  writeFileSync(policy, '[[rule]]\ntoolName = "*"\ndecision = "deny"\npriority = 999\n', {
    mode: 0o600
  })
  writeFileSync(
    join(dir, '.gemini', 'settings.json'),
    JSON.stringify({
      security: { auth: { selectedType: 'gemini-api-key' } },
      general: { enableAutoUpdate: false },
      tools: { core: [] },
      telemetry: { enabled: false }
    }),
    { mode: 0o600 }
  )
  const cli = join(
    homedir(),
    '.nexus',
    'gemini-cli',
    'node_modules',
    '@google',
    'gemini-cli',
    'bundle',
    'gemini.js'
  )
  const managed = existsSync(cli)
  // Only the bridge connects to the upstream provider.
  const env = codexEnvironment(dir)
  for (const name of Object.keys(env)) {
    if (/^(https?|all)_proxy$/i.test(name)) {
      delete env[name]
    }
  }
  input.markPending()
  const child = spawnProcess({
    program: managed ? process.execPath : 'gemini',
    args: [
      ...(managed ? [cli] : []),
      '-m',
      input.model,
      '-p',
      'Respond to the preceding user message without using tools.',
      '--output-format',
      'stream-json',
      '--policy',
      policy,
      ...(input.threadId ? ['--resume', z.uuid().parse(input.threadId)] : [])
    ],
    env: {
      ...env,
      GEMINI_CLI_HOME: dir,
      GEMINI_CLI_TRUST_WORKSPACE: 'true',
      GEMINI_CLI_NO_RELAUNCH: 'true',
      GEMINI_API_KEY: input.key,
      GOOGLE_GEMINI_BASE_URL: input.endpoint
    },
    cwd: dir,
    stdio: 'pipe',
    detached: process.platform !== 'win32'
  })
  let incompatible = false
  let failure: string | undefined
  let session: string | undefined
  let ok = false
  let text = false
  const done = Promise.withResolvers<void>()
  function fail() {
    done.reject(
      new Error(
        incompatible
          ? 'Gemini CLI 不支持当前只读策略，请升级后重试'
          : 'Gemini CLI 未完成回复，请检查安装、模型和中转站 Gemini 接口'
      )
    )
    void forceTerminateProcessTree(child).catch(() => {})
  }
  const startup = setTimeout(fail, 30000)
  input.signal.addEventListener('abort', fail, { once: true })
  child.once('error', fail)
  child.stdin.once('error', fail)
  child.stdout.once('error', fail)
  child.stderr.once('error', fail)
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (text: string) => {
    if (/unknown arguments?.*policy|error loading policy|invalid policy/i.test(text)) {
      incompatible = true
      fail()
    }
  })
  child.once('close', (code) => {
    if (code === 0 && session && ok && text) {
      done.resolve()
    } else {
      done.reject(
        new Error(failure ?? 'Gemini CLI 未完成回复，请检查安装、模型和中转站 Gemini 接口')
      )
    }
  })
  createProviderRecordReader({
    stdout: child.stdout,
    onFatal: fail,
    onRejected: fail,
    onRecord(value) {
      const frame = readRecord(value)
      if (frame.type === 'init') {
        const id = z.uuid().safeParse(frame.session_id)
        if (
          !id.success ||
          (input.threadId && id.data !== input.threadId) ||
          frame.model !== input.model
        ) {
          return fail()
        }
        clearTimeout(startup)
        session = id.data
        input.onEvent('notice', `Gemini CLI · ${input.model} · 仅聊天`)
      } else if (
        frame.type === 'message' &&
        frame.role === 'assistant' &&
        typeof frame.content === 'string' &&
        session
      ) {
        text ||= !!frame.content.trim()
        input.onEvent('delta', frame.content)
      } else if (frame.type === 'result') {
        ok = frame.status === 'success'
        if (!ok) {
          failure = agentFailure(frame.error)
        }
        const { input_tokens: usedTokens, output_tokens: output } = readRecord(frame.stats)
        if (typeof usedTokens === 'number' && typeof output === 'number') {
          input.onSpend(usedTokens, output)
        }
        if (ok && typeof usedTokens === 'number' && usedTokens > 0) {
          input.onContext({ usedTokens })
        }
      } else if (frame.type === 'tool_use') {
        fail()
      }
    }
  })
  child.stdin.end(input.prompt)
  try {
    await done.promise
    input.signal.throwIfAborted()
    if (session) {
      input.onThread(session)
    }
  } finally {
    clearTimeout(startup)
    input.signal.removeEventListener('abort', fail)
  }
}

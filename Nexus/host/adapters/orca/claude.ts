import { spawnProcess } from '@orca/process-host'
import { forceTerminateProcessTree } from '@orca/process-host/process-tree-termination'
import { join, delimiter } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { createProviderRecordReader } from '../../../../src/main/provider-process/provider-record-reader'
import { readRecord } from '../../../../src/main/codex/app-server/codex-item-field-readers'
import { codexEnvironment } from './codex-stdio'
import type { AgentInput } from './codex'

export async function runClaude(input: AgentInput): Promise<void> {
  input.signal.throwIfAborted()
  if (input.fullAccess) {
    throw new Error('Claude Code 当前仅支持对话')
  }
  if (!input.endpoint || !input.key || !input.model) {
    throw new Error('请配置 Claude Code 接口与模型')
  }
  const env = codexEnvironment(input.home)
  const session = input.threadId ?? randomUUID()
  const child = spawnProcess({
    program: 'claude',
    args: [
      '-p',
      '--bare',
      '--verbose',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--include-partial-messages',
      '--tools',
      '',
      '--strict-mcp-config',
      '--disable-slash-commands',
      '--model',
      input.model,
      input.threadId ? '--resume' : '--session-id',
      session
    ],
    cwd: input.home,
    env: {
      ...env,
      PATH: [env.PATH, join(homedir(), '.local', 'bin')].filter(Boolean).join(delimiter),
      CLAUDE_CONFIG_DIR: join(input.home, '.claude'),
      ANTHROPIC_API_KEY: input.key,
      ANTHROPIC_BASE_URL: input.endpoint,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1'
    },
    stdio: 'pipe',
    detached: process.platform !== 'win32'
  })
  const done = Promise.withResolvers<void>()
  let streamed = false,
    started = false,
    success = false
  const stop = () => {
    void forceTerminateProcessTree(child).catch(() => {})
  }
  const fail = () => {
    done.reject(new Error('Claude Code 请求失败，请检查接口、密钥与模型'))
    stop()
  }
  const abort = () => {
    done.reject(input.signal.reason)
    stop()
  }
  input.signal.addEventListener('abort', abort, { once: true })
  child.once('error', () => done.reject(new Error('无法启动 Claude Code，请检查安装与 PATH')))
  child.stdin.on('error', fail)
  child.stdout.on('error', fail)
  child.stderr.on('error', fail)
  child.stderr.resume()
  child.once('close', (code) => {
    if (code === 0 && success) {
      done.resolve()
    } else {
      done.reject(new Error('Claude Code 未完成对话，请检查 CLI 版本和账户配置'))
    }
  })
  createProviderRecordReader({
    stdout: child.stdout,
    onRejected: fail,
    onFatal: fail,
    onRecord(value) {
      try {
        const frame = readRecord(value)
        if (input.signal.aborted) {
          return
        }
        if (frame.session_id && frame.session_id !== session) {
          return fail()
        }
        if (frame.type === 'system' && frame.subtype === 'init') {
          input.onEvent('notice', `Claude Code · ${input.model} · 仅聊天`)
          started = true
        } else if (frame.type === 'stream_event') {
          const delta = readRecord(readRecord(frame.event).delta)
          if (delta.type === 'text_delta' && typeof delta.text === 'string') {
            streamed = true
            input.onEvent('delta', delta.text)
          }
        } else if (frame.type === 'result') {
          if (frame.is_error || frame.subtype !== 'success' || !started) {
            return fail()
          }
          if (!streamed && typeof frame.result === 'string') {
            input.onEvent('delta', frame.result)
          }
          input.onThread(session)
          success = true
        }
      } catch {
        fail()
      }
    }
  })
  const content: unknown[] = (input.images ?? []).map((url) => ({
    type: 'image',
    source: { type: 'base64', media_type: url.slice(5, url.indexOf(';')), data: url.split(',')[1] }
  }))
  content.push({ type: 'text', text: input.prompt })
  child.stdin.end(`${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`)
  try {
    await done.promise
  } finally {
    input.signal.removeEventListener('abort', abort)
  }
}

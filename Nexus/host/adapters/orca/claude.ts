import { agentFailure } from './agent-failure'
import { contextTokensFromUsage } from '../../../core/shared/agent-session/conversation-context/agent-session-context-usage'
import { nativeClaudeEvents } from './claude-events'
import { browserInstructions } from '../../domains/browser-actions'
import { claudeProject } from './claude-project'
import { spawnProcess } from '../../../core/packages/process-host/src/run-process'
import { forceTerminateProcessTree } from '../../../core/packages/process-host/src/process-tree-termination'
import { claudeSpec } from './claude-process'
import { randomUUID } from 'node:crypto'
import { createProviderRecordReader } from '../../../core/main/provider-process/provider-record-reader'
import { readRecord } from '../../../core/main/codex/app-server/codex-item-field-readers'
import type { AgentInput } from './codex'

export async function runClaude(input: AgentInput, cancelPending: () => void): Promise<void> {
  input.signal.throwIfAborted()
  const lifetime = new AbortController()
  const native = !!input.nativeProject && input.fullAccess && !input.chat && !input.readOnly
  let step = 0
  const nextStep = () => ++step
  const trace = nativeClaudeEvents(input.onEvent, nextStep)
  const project =
    (!input.chat && input.tool) || input.extension || input.browser
      ? claudeProject(
          {
            ...input,
            chat: native || input.chat,
            signal: AbortSignal.any([input.signal, lifetime.signal])
          },
          nextStep
        )
      : undefined
  const init = randomUUID()
  const mode =
    input.chat || (!native && !project)
      ? '仅聊天'
      : input.readOnly
        ? '只读'
        : input.fullAccess
          ? '完全访问'
          : '编辑需确认'
  const login = !input.endpoint && !input.key
  if ((!login && (!input.endpoint || !input.key)) || !input.model) {
    throw new Error('请配置 Claude Code 接口与模型')
  }
  const spec = claudeSpec(input.home)
  const session = input.threadId ?? randomUUID()
  input.markPending()
  const builtins = native ? ['Read', 'Glob', 'Grep', 'Bash', 'Edit', 'Write'] : []
  const allowed = [...builtins, ...(project ? ['mcp__nexus'] : [])]
  const child = spawnProcess({
    ...spec,
    cwd: native ? input.cwd : spec.cwd,
    args: [
      '-p',
      ...(login ? ['--setting-sources', ''] : ['--bare']),
      '--verbose',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--include-partial-messages',
      '--tools',
      builtins.join(','),
      '--strict-mcp-config',
      '--disable-slash-commands',
      ...(allowed.length ? ['--allowedTools', allowed.join(',')] : []),
      ...(project && (!native || input.browser)
        ? [
            '--append-system-prompt',
            [
              native
                ? ''
                : input.chat
                  ? 'Use nexus_extension for listed skills or tools. Do not access the workspace.'
                  : 'Use Nexus MCP tools for the selected workspace. Paths are relative to its root. Use browse for discovery. Use only the file tools to change files. Never bypass a denial.',
              input.browser && browserInstructions
            ]
              .filter(Boolean)
              .join('\n')
          ]
        : []),
      ...(input.effort ? ['--effort', input.effort] : []),
      '--model',
      input.model,
      input.threadId ? '--resume' : '--session-id',
      session
    ],
    env: login
      ? spec.env
      : { ...spec.env, ANTHROPIC_API_KEY: input.key, ANTHROPIC_BASE_URL: input.endpoint },
    stdio: 'pipe',
    detached: process.platform !== 'win32'
  })
  const done = Promise.withResolvers<void>()
  let lastContext = 0
  let streamed = false,
    started = false,
    success = false
  const stop = () => {
    void forceTerminateProcessTree(child).catch(() => {})
  }
  let failure: string | undefined
  const fail = () => {
    done.reject(new Error(failure ?? 'Claude Code 请求失败，请检查接口、密钥与模型'))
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
      done.reject(new Error(failure ?? 'Claude Code 未完成对话，请检查 CLI 版本和账户配置'))
    }
  })
  function send(frame: unknown) {
    if (!lifetime.signal.aborted && !input.signal.aborted && !child.stdin.writableEnded) {
      child.stdin.write(`${JSON.stringify(frame)}\n`)
    }
  }
  const outstanding = new Set<unknown>()
  async function control(frame: Record<string, unknown>) {
    const request = readRecord(frame.request)
    const request_id = frame.request_id
    if (project && request.subtype === 'mcp_message' && request.server_name === 'nexus') {
      outstanding.add(request_id)
      const mcp_response = await project.rpc(readRecord(request.message))
      outstanding.delete(request_id)
      send({
        type: 'control_response',
        response: { subtype: 'success', request_id, response: { mcp_response } }
      })
    } else {
      send({
        type: 'control_response',
        response: { subtype: 'error', request_id, error: 'Unsupported control request' }
      })
    }
  }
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
        if (frame.type === 'control_cancel_request' && outstanding.has(frame.request_id)) {
          return fail()
        }
        if (frame.type === 'control_request') {
          void control(frame).catch(fail)
          return
        }
        if (frame.type === 'control_response' && project) {
          const response = readRecord(frame.response)
          if (response.request_id === init) {
            clearTimeout(timer)
            if (response.subtype !== 'success') {
              return fail()
            }
            send(user)
          }
          return
        }
        if (frame.session_id && frame.session_id !== session) {
          return fail()
        }
        if (native) {
          trace(frame)
        }
        if (frame.type === 'system' && frame.subtype === 'init') {
          input.onEvent('notice', `Claude Code · ${input.model} · ${mode}`)
          started = true
        } else if (frame.type === 'stream_event') {
          const delta = readRecord(readRecord(frame.event).delta)
          if (delta.type === 'text_delta' && typeof delta.text === 'string') {
            streamed = true
            input.onEvent('delta', delta.text)
          }
        } else if (frame.type === 'assistant') {
          failure = agentFailure(frame.error)
          const usage = readRecord(readRecord(frame.message).usage)
          const count = (v: unknown) => (typeof v === 'number' && v > 0 ? v : 0)
          const tokens = contextTokensFromUsage({
            inputTokens: count(usage.input_tokens),
            cacheCreationInputTokens: count(usage.cache_creation_input_tokens),
            cacheReadInputTokens: count(usage.cache_read_input_tokens),
            outputTokens: count(usage.output_tokens)
          })
          if (tokens) {
            lastContext = tokens
          }
        } else if (frame.type === 'result') {
          const usage = readRecord(frame.usage)
          if (typeof usage.input_tokens === 'number' && typeof usage.output_tokens === 'number') {
            input.onSpend(
              usage.input_tokens +
                Number(usage.cache_creation_input_tokens ?? 0) +
                Number(usage.cache_read_input_tokens ?? 0),
              usage.output_tokens
            )
          }
          if (frame.is_error || frame.subtype !== 'success' || !started || outstanding.size) {
            failure = agentFailure(frame.subtype) ?? agentFailure(frame.error) ?? failure
            return fail()
          }
          if (!streamed && typeof frame.result === 'string') {
            input.onEvent('delta', frame.result)
          }
          if (lastContext) {
            input.onContext({ usedTokens: lastContext })
          }
          input.onThread(session)
          success = true
          child.stdin.end()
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
  const user = { type: 'user', message: { role: 'user', content } }
  const timer = project ? setTimeout(fail, 20000) : undefined
  if (project) {
    send({
      type: 'control_request',
      request_id: init,
      request: {
        subtype: 'initialize',
        sdkMcpServers: ['nexus'],
        sdkMcpServerConfigs: { nexus: { timeout: 480000 } }
      }
    })
  } else {
    send(user)
    child.stdin.end()
  }
  try {
    await done.promise
  } finally {
    clearTimeout(timer)
    lifetime.abort()
    cancelPending()
    input.signal.removeEventListener('abort', abort)
    await project?.drain()
  }
}

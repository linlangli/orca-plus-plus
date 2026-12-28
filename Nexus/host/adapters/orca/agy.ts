import { agyQuestion } from './agy-question'
import { agyProgress } from './agy-trace'
import { historyPrompt } from '../../storage/thread-handoff'
import { agyTrace } from './agy-trace'
import { AgyEdits } from './agy-edits'
import type { TextChange } from '../../storage/change-log'
import { spawnProcess } from '../../../core/packages/process-host/src/run-process'
import { forceTerminateProcessTree } from '../../../core/packages/process-host/src/process-tree-termination'
import { createProviderRecordReader } from '../../../core/main/provider-process/provider-record-reader'
import { readRecord } from '../../../core/main/codex/app-server/codex-item-field-readers'
import { redactString } from '../../../core/shared/observability/redactor'
import { isAntigravityProviderFailureNotice, isAntigravityQuotaNotice } from './agy-notices'
import { choose, availableIds } from './agy-models'
import { agySpec } from './agy-process'
import type { AgentInput } from './codex'

type Frame = Record<string, unknown>
export function runAgy(
  input: AgentInput,
  cancelPending: () => void,
  record: (edit: TextChange) => void
) {
  const edits = input.chat || input.readOnly ? undefined : new AgyEdits(input, record)
  return agySession(input.home, input.key, input, cancelPending, edits)
}
export async function agySession(
  home: string,
  key?: string,
  input?: AgentInput,
  cancelPending?: () => void,
  edits?: AgyEdits
) {
  input?.signal.throwIfAborted()
  const full = input?.fullAccess && !input.readOnly && !input.chat
  const restricted = input?.readOnly || input?.chat
  const child = spawnProcess({
    ...agySpec(home, key),
    args: [
      'acp',
      '--disable-telemetry',
      '--include-default-customizations=false',
      ...(restricted ? ['--sandbox'] : [])
    ],
    stdio: 'pipe',
    detached: process.platform !== 'win32'
  })
  const calls = new Map<string, number>()
  let sequence = 0
  let sessionId = ''
  let providerError: string | undefined
  let active = false
  let closed = false
  let waiting:
    | { id: number; resolve: (data: Frame) => void; reject: (e: Error) => void }
    | undefined
  const failure = new Error('无法连接 Antigravity，请检查 agy 安装、账户授权和网络')
  function fail() {
    closed = true
    waiting?.reject(failure)
  }
  function write(value: Frame) {
    if (!closed) {
      child.stdin.write(`${JSON.stringify(value)}\n`)
    }
  }
  function request(method: string, params: Frame): Promise<Frame> {
    if (closed) {
      throw failure
    }
    const id = ++sequence
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Antigravity 响应超时')),
        method === 'session/prompt' ? 1800000 : 20000
      )
      waiting = {
        id,
        resolve: (data) => {
          clearTimeout(timer)
          resolve(data)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        }
      }
      write({ id, jsonrpc: '2.0', method, params })
    })
  }
  function abort() {
    if (sessionId) {
      write({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId } })
    }
    fail()
  }
  child.once('error', fail)
  child.once('close', fail)
  child.stdin.on('error', fail)
  child.stdout.on('error', fail)
  child.stderr.on('error', fail)
  child.stderr.resume()
  input?.signal.addEventListener('abort', abort, { once: true })
  async function permission(id: unknown, p: Frame) {
    const tool = readRecord(p.toolCall)
    if (String(tool.toolCallId).startsWith('interaction_')) {
      const optionId =
        active && input && !input.signal.aborted && p.sessionId === sessionId
          ? await agyQuestion(input, tool.title, p.options)
          : undefined
      const outcome =
        optionId && active && !input?.signal.aborted
          ? { outcome: 'selected', optionId }
          : { outcome: 'cancelled' }
      write({ jsonrpc: '2.0', id, result: { outcome } })
      return
    }
    const options = Array.isArray(p.options) ? p.options.map(readRecord) : []
    const once = options.find((o) => o.kind === 'allow_once')
    let allow = false
    if (
      active &&
      input &&
      !restricted &&
      once &&
      typeof once.optionId === 'string' &&
      p.sessionId === sessionId &&
      !input.signal.aborted
    ) {
      const detail = [tool.title, tool.rawInput && JSON.stringify(tool.rawInput, null, 2)]
        .filter(Boolean)
        .join('\n')
      allow =
        !!full ||
        (!!detail &&
          detail === redactString(detail) &&
          (await input.approve(`Antigravity · ${input.cwd}\n${detail}`)))
    }
    if (active && edits && p.sessionId === sessionId) {
      await edits.update(tool, allow)
    }
    write({
      jsonrpc: '2.0',
      id,
      result: {
        outcome: allow
          ? { outcome: 'selected', optionId: once?.optionId }
          : { outcome: 'cancelled' }
      }
    })
  }
  function receive(frame: Frame) {
    const p = readRecord(frame.params)
    if (frame.method && frame.id !== undefined) {
      if (frame.method === 'session/request_permission') {
        void permission(frame.id, p).catch(fail)
      } else {
        write({
          jsonrpc: '2.0',
          id: frame.id,
          error: { code: -32601, message: 'Unsupported method' }
        })
      }
      return
    }
    if (waiting && frame.id === waiting.id) {
      const w = waiting
      waiting = undefined
      if (frame.error) {
        w.reject(
          new Error(
            readRecord(frame.error).code === -32000
              ? '请先登录 Antigravity'
              : `Antigravity 请求失败（${String(readRecord(frame.error).code)}），请检查账户和模型`
          )
        )
      } else {
        w.resolve(readRecord(frame.result))
      }
      return
    }
    if (!input || !active || frame.method !== 'session/update' || p.sessionId !== sessionId) {
      return
    }
    const u = readRecord(p.update)
    agyProgress(input, u)
    const content = readRecord(u.content)
    if (
      u.sessionUpdate === 'agent_message_chunk' &&
      content.type === 'text' &&
      typeof content.text === 'string'
    ) {
      if (isAntigravityQuotaNotice(content.text)) {
        providerError = 'Antigravity 额度不足，请稍后重试或切换账户'
      } else if (isAntigravityProviderFailureNotice(content.text)) {
        providerError = /API_KEY_|API key not valid|UNAUTHENTICATED/i.test(content.text)
          ? key
            ? 'Gemini API Key 无效或已过期，请在账户管理中更新'
            : 'Google 授权失效，请重新登录 Antigravity'
          : 'Antigravity 请求失败，请检查账户、模型和网络'
      } else {
        input.onEvent('delta', content.text)
      }
    }
    if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
      void edits?.update(u)
      const trace = agyTrace(u, calls, input.cwd)
      if (trace) {
        input.onEvent('tool', trace)
      }
    }
  }
  createProviderRecordReader({
    stdout: child.stdout,
    onRecord: (v) => {
      try {
        receive(readRecord(v))
      } catch {
        fail()
      }
    },
    onFatal: fail,
    onRejected: fail
  })
  try {
    const init = await request('initialize', {
      protocolVersion: 1,
      clientCapabilities: {},
      clientInfo: { name: 'nexus', version: '1' }
    })
    if (key) {
      await request('authenticate', { methodId: 'gemini-api-key' })
    }
    const cwd = input?.cwd ?? home
    const resume =
      readRecord(init.agentCapabilities).loadSession === true ? input?.threadId : undefined
    const info = await request(resume ? 'session/load' : 'session/new', {
      cwd,
      mcpServers: [],
      ...(resume ? { sessionId: resume } : {})
    })
    const models = readRecord(info.models)
    const ids = availableIds(models)
    if (!input) {
      return ids
    }
    const id = resume ?? info.sessionId
    if (typeof id !== 'string' || !id) {
      throw failure
    }
    sessionId = id
    await request('session/set_mode', { sessionId, modeId: 'default' })
    const model = input.model
      ? choose(ids, models.currentModelId, input.model, input.effort)
      : models.currentModelId
    if (input.model) {
      await request('session/set_model', { sessionId, modelId: model })
    }
    input.onThread(sessionId)
    input.onEvent(
      'notice',
      `Antigravity · ${String(model ?? '默认模型')} · ${input.chat ? '仅聊天' : restricted ? '只读' : full ? '完全访问' : '按需审批'}`
    )
    active = true
    const messages = input.threadId && !resume ? input.rebuild() : input.history
    const prompt: Frame[] = [{ type: 'text', text: historyPrompt(messages) + input.prompt }]
    for (const url of input.images ?? []) {
      prompt.push({
        type: 'image',
        mimeType: url.slice(5, url.indexOf(';')),
        data: url.split(',')[1]
      })
    }
    const result = await request('session/prompt', { sessionId, prompt })
    if (providerError) {
      throw new Error(providerError)
    }
    if (result.stopReason !== 'end_turn') {
      throw new Error('Antigravity 会话提前结束，请核对执行记录')
    }
    return ids
  } finally {
    active = false
    closed = true
    cancelPending?.()
    input?.signal.removeEventListener('abort', abort)
    child.stdin.end()
    if (child.exitCode === null && !input?.signal.aborted) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 1000)
        child.once('close', () => {
          clearTimeout(timer)
          resolve()
        })
      })
    }
    if (child.exitCode === null) {
      await forceTerminateProcessTree(child).catch(() => {})
    }
    await edits?.drain()
  }
}

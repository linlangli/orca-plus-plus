import { answerQuestions } from './codex-questions'
import { openCodexThread } from './codex-thread'
import { measureTurn } from './codex-timing'
import { readCodexContextUsage } from './codex-catalog'
import { codexPermissions } from './codex-permissions'
import { realpathSync } from 'node:fs'
import { redactString } from '../../../core/shared/observability/redactor'
import {
  readRecord,
  readString
} from '../../../core/main/codex/app-server/codex-item-field-readers'
import { acquireCodex } from './codex-pool'
import { ExpiredLogin, expiredLogin } from './codex-stdio'
import { createSteer } from './codex-steer'
import { planTrace, toolTrace } from './codex-tool-trace'
import { extensionTool } from '../../domains/integration-catalog'

type Frame = Record<string, unknown>
import type { AgentInput } from './agent-input'
export type { AgentInput } from './agent-input'
export async function runCodex(input: AgentInput, relayUrl?: string): Promise<void> {
  input.signal.throwIfAborted()
  const policy = codexPermissions(input)
  const cwd = realpathSync.native(input.cwd)
  const home = realpathSync.native(input.home)
  let threadId: string | undefined
  let turnId: string | undefined
  let approvalId: string | number | undefined
  const streamed = new Set<string>()
  const steps = new Map<string, number>()
  const timing = measureTurn()
  const { rpc, reused, release } = acquireCodex(home, cwd, input, receive, relayUrl)
  let succeeded = false

  let activeModel: string | undefined
  let lastTotal = -1
  let sent = 0
  let received = 0
  function sendPrompt(id: string, prefix: string, model?: string) {
    activeModel = model
    threadId = id
    input.signal.throwIfAborted()
    timing.turn()
    rpc.request(
      'turn/start',
      {
        threadId,
        cwd,
        ...policy.turn,
        model: input.model,
        effort: input.effort,
        input: [
          { type: 'text', text: prefix + input.prompt, text_elements: [] },
          ...(input.images ?? []).map((url) => ({ type: 'image', url }))
        ]
      },
      (reply) => {
        const turn = readRecord(reply.turn)
        const id = readString(turn, 'id')
        if (!id || (turnId && id !== turnId)) {
          throw new Error('Codex 返回的轮次标识无效')
        }
        turnId = id
        if (turn.status !== 'inProgress') {
          finish(turn)
        } else {
          input.onReady(
            createSteer(
              rpc,
              threadId,
              id,
              () => !succeeded && !input.signal.aborted && approvalId === undefined && id === turnId
            )
          )
        }
      }
    )
  }

  function finish(turn: Frame) {
    if (!input.key && expiredLogin(turn.error)) {
      return rpc.settle(new ExpiredLogin())
    }
    if (turn.status === 'completed') {
      rpc.settle()
    } else {
      rpc.settle(
        new Error(turn.status === 'interrupted' ? 'Codex 已中断' : 'Codex 执行失败，请核对本轮结果')
      )
    }
  }

  async function handleRequest(id: string | number, method: unknown, params: Frame) {
    const command = readString(params, 'command')
    const scopeMatches =
      !!threadId && !!turnId && params.threadId === threadId && params.turnId === turnId
    const available = scopeMatches && approvalId === undefined && !input.signal.aborted
    if (method === 'item/tool/requestUserInput') {
      if (!available) {
        rpc.send({ id, result: { answers: {} } })
        return
      }
      approvalId = id
      const answers = await answerQuestions(input, params.questions)
      if (approvalId === id && !input.signal.aborted) {
        approvalId = undefined
        rpc.send({ id, result: { answers } })
      }
      return
    }
    if (method === 'item/tool/call') {
      const tool = readString(params, 'tool')
      const handler = tool === extensionTool.name ? input.extension : input.tool
      let reply = { success: false, text: 'Tool unavailable for this request.' }
      if (
        handler &&
        (!input.readOnly || tool === 'nexus_read_file') &&
        tool &&
        available &&
        !params.namespace
      ) {
        approvalId = id
        reply = await handler(tool, params.arguments)
        if (approvalId !== id || input.signal.aborted) {
          return
        }
        approvalId = undefined
      }
      rpc.send({
        id,
        result: { success: reply.success, contentItems: [{ type: 'inputText', text: reply.text }] }
      })
      return
    }
    if (method === 'item/commandExecution/requestApproval') {
      let allow = false
      if (
        !policy.full &&
        !input.chat &&
        !input.readOnly &&
        available &&
        command &&
        command.length <= 4096 &&
        redactString(command) === command &&
        (params.kind === 'command' || params.kind === undefined) &&
        params.cwd === cwd &&
        !params.networkApprovalContext
      ) {
        approvalId = id
        allow = await input.approve(`允许本次命令突破只读限制？\n${cwd}\n${command}`)
        if (approvalId !== id || input.signal.aborted) {
          return
        }
        approvalId = undefined
      } else {
        input.onEvent('notice', '已拒绝无法核对范围的命令请求')
      }
      rpc.send({ id, result: { decision: allow ? 'accept' : 'decline' } })
      return
    }
    if (method === 'item/fileChange/requestApproval') {
      rpc.send({ id, result: { decision: 'decline' } })
    } else if (method === 'item/permissions/requestApproval') {
      rpc.send({ id, result: { permissions: {}, scope: 'turn' } })
    } else {
      rpc.send({ id, error: { code: -32601, message: 'Unsupported Codex request' } })
    }
    input.onEvent('notice', '已拒绝只读模式不支持的操作')
  }

  function receive({ method, id, params: raw }: Frame) {
    const params = readRecord(raw)
    if (typeof id === 'number' || typeof id === 'string') {
      void handleRequest(id, method, params).catch(() =>
        rpc.settle(new Error('Codex 审批处理失败'))
      )
      return
    }
    if (!threadId || params.threadId !== threadId) {
      return
    }
    const turn = readRecord(params.turn)
    if (method === 'turn/started' && !turnId) {
      turnId = readString(turn, 'id') ?? undefined
    }
    if (!turnId) {
      return
    }
    if (method === 'turn/completed' && turn.id === turnId) {
      return finish(turn)
    }
    if (
      method === 'serverRequest/resolved' &&
      params.requestId === approvalId &&
      approvalId !== undefined
    ) {
      approvalId = undefined
      return rpc.settle(new Error('Codex 已撤回审批，请核对任务状态'))
    }
    if (method === 'thread/tokenUsage/updated' && (!params.turnId || params.turnId === turnId)) {
      const usage = readRecord(params.tokenUsage)
      const total = readRecord(usage.total).totalTokens
      const { inputTokens, outputTokens } = readRecord(usage.last)
      if (
        params.turnId === turnId &&
        typeof total === 'number' &&
        total > lastTotal &&
        typeof inputTokens === 'number' &&
        typeof outputTokens === 'number' &&
        inputTokens >= 0 &&
        outputTokens >= 0
      ) {
        lastTotal = total
        sent += inputTokens
        received += outputTokens
        input.onSpend(sent, received, activeModel)
      }
      const used = readCodexContextUsage(params, Date.now())?.used
      if (used?.kind === 'report') {
        input.onContext({ usedTokens: used.usedTokens, windowTokens: used.windowTokens })
      }
      return
    }
    if (params.turnId !== turnId) {
      return
    }
    if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
      if (typeof params.itemId === 'string') {
        streamed.add(params.itemId)
      }
      timing.delta()
      input.onEvent('delta', params.delta)
    } else if (method === 'item/started' || method === 'item/completed') {
      const item = readRecord(params.item)
      const completed = method === 'item/completed'
      if (
        item.type === 'agentMessage' &&
        completed &&
        typeof item.text === 'string' &&
        !streamed.has(String(item.id))
      ) {
        timing.delta()
        input.onEvent('delta', item.text)
      } else {
        const trace = toolTrace(item, completed)
        if (trace) {
          const id = readString(item, 'id')
          if (id) {
            const step = steps.get(id) ?? steps.size + 1
            steps.set(id, step)
            input.onEvent('tool', trace, { step, phase: completed ? 'completed' : 'started' })
          } else {
            input.onEvent('tool', trace)
          }
        }
      }
    } else if (method === 'turn/plan/updated' && Array.isArray(params.plan)) {
      if (params.plan.length) {
        input.onEvent('tool', planTrace(params.plan))
      }
    } else if (method === 'error' && params.willRetry) {
      input.onEvent('notice', 'Codex 正在重试连接')
    }
  }

  function abort() {
    if (turnId) {
      rpc.send({ id: 0, method: 'turn/interrupt', params: { threadId, turnId } })
    }
    rpc.settle(new Error('Codex 已停止'))
  }
  input.signal.addEventListener('abort', abort, { once: true })
  const readAccount = () => {
    timing.ready()
    rpc.request('account/read', { refreshToken: false }, (account) =>
      openCodexThread(rpc, input, cwd, policy, account, sendPrompt)
    )
  }
  try {
    if (reused) {
      readAccount()
    } else {
      rpc.request(
        'initialize',
        {
          clientInfo: { name: 'nexus_desktop', title: 'Nexus', version: '0.0.1' },
          capabilities: { experimentalApi: true }
        },
        (info) => {
          if (info.codexHome !== home) {
            throw new Error('Codex 未使用 Nexus 专用目录')
          }
          rpc.send({ method: 'initialized' })
          readAccount()
        }
      )
    }
    await rpc.done
    timing.finish()
    succeeded = true
  } finally {
    input.signal.removeEventListener('abort', abort)
    await release(succeeded && approvalId === undefined ? threadId : undefined)
  }
}

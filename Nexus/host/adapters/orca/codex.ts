import { codexRequests } from './codex-requests'
import { openCodexThread } from './codex-thread'
import { measureTurn } from './codex-timing'
import { readCodexContextUsage } from './codex-catalog'
import { codexPermissions } from './codex-permissions'
import { realpathSync } from 'node:fs'
import {
  readRecord,
  readString
} from '../../../core/main/codex/app-server/codex-item-field-readers'
import { acquireCodex } from './codex-pool'
import { turnFailure } from './codex-stdio'
import { createSteer } from './codex-steer'
import { planTrace, trackCodexTools } from './codex-tool-trace'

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
  const streamed = new Set<string>()
  const tools = trackCodexTools(input)
  const timing = measureTurn()
  const { rpc, reused, release } = acquireCodex(home, cwd, input, receive, relayUrl)
  const requests = codexRequests(
    input,
    rpc,
    tools,
    cwd,
    policy.full,
    (params) => !!threadId && !!turnId && params.threadId === threadId && params.turnId === turnId
  )
  let succeeded = false
  let terminalError: unknown
  let retrying = false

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
              () => !succeeded && !input.signal.aborted && !requests.busy && id === turnId
            )
          )
        }
      }
    )
  }

  function finish(turn: Frame) {
    requests.close()
    rpc.settle(
      turn.status === 'completed' ? undefined : turnFailure(turn, terminalError, !!input.key)
    )
  }

  function receive({ method, id, params: raw }: Frame) {
    const params = readRecord(raw)
    if (typeof id === 'number' || typeof id === 'string') {
      requests.enqueue(id, method, params)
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
    if (method === 'serverRequest/resolved') {
      return requests.resolved(params.requestId)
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
    if (method === 'error') {
      if (params.willRetry) {
        if (!retrying) {
          input.onEvent('notice', 'Codex 正在重试连接')
        }
        retrying = true
      } else {
        terminalError = params.error
      }
      return
    }
    if (method === 'item/commandExecution/outputDelta') {
      return tools.output(params)
    }
    if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
      if (typeof params.itemId === 'string') {
        streamed.add(params.itemId)
      }
      retrying = false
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
        tools.item(item, completed)
      }
    } else if (method === 'turn/plan/updated' && Array.isArray(params.plan)) {
      if (params.plan.length) {
        input.onEvent('tool', planTrace(params.plan))
      }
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
    requests.close()
    input.signal.removeEventListener('abort', abort)
    await release(succeeded && !requests.busy ? threadId : undefined)
  }
}

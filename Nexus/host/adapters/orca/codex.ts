import { measureTurn } from './codex-timing'
import { readCodexContextUsage } from './codex-catalog'
import { codexPermissions } from './codex-permissions'
import { realpathSync } from 'node:fs'
import { redactString } from '../../../core/shared/observability/redactor'
import {
  readRecord,
  readString
} from '../../../core/main/codex/app-server/codex-item-field-readers'
import { ExpiredLogin, expiredLogin, startCodexServer } from './codex-stdio'
import { createSteer } from './codex-steer'
import { planTrace, toolTrace } from './codex-tool-trace'
import { extensionTool } from '../../domains/integration-catalog'
import { projectTools } from '../../domains/project-tools'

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
  const timing = measureTurn()
  const rpc = startCodexServer(home, receive, input.key, relayUrl)

  function startThread(result: Frame) {
    if (result.requiresOpenaiAuth !== false && !result.account) {
      throw new Error('请先在执行主机上登录 Nexus 专用的 Codex 账户')
    }
    const params = {
      cwd,
      model: input.model,
      ...policy.thread,
      ...(input.tool && {
        developerInstructions: input.readOnly
          ? 'Read-only review. Do not change files or request elevated permissions.'
          : 'Use only nexus_create_file for new files. Before modifying or deleting an existing file always call nexus_read_file then nexus_edit_file or nexus_delete_file. Never change files through shell or apply_patch. If these tools are unavailable, explain that a new project tab is needed. After a refusal do not retry the change or seek other permissions.'
      }),
      ...(input.chat && {
        developerInstructions:
          '这是独立聊天。只根据当前对话回答，不要访问项目或执行命令。只允许通过 nexus_extension 使用本轮明确列出的技能和工具。',
        config: {
          features: {
            shell_tool: false,
            unified_exec: false,
            multi_agent: false,
            shell_snapshot: false,
            memories: false
          }
        }
      })
    }
    if (input.threadId) {
      rpc.request(
        'thread/resume',
        { ...params, threadId: input.threadId, excludeTurns: true },
        startTurn
      )
    } else {
      const dynamicTools = [...(input.tool ? projectTools : []), extensionTool]
      rpc.request('thread/start', { ...params, dynamicTools }, startTurn)
    }
  }

  function startTurn(result: Frame) {
    const sandbox = readRecord(result.sandbox)
    const id = readString(readRecord(result.thread), 'id')
    if (!id || (input.threadId && id !== input.threadId) || result.cwd !== cwd) {
      throw new Error('Codex 线程或工作目录不匹配，已取消发送')
    }
    policy.verify(result, sandbox)
    threadId = id
    input.onThread(id)
    input.onEvent(
      'notice',
      `Codex · ${redactString(readString(result, 'model') ?? '默认模型')} · ${input.chat ? '仅聊天' : input.readOnly ? '只读' : input.tool ? (input.fullAccess ? '完全访问' : '编辑需确认') : '只读 · 按需审批'}`
    )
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
          { type: 'text', text: input.prompt, text_elements: [] },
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
              () => !input.signal.aborted && approvalId === undefined && id === turnId
            )
          )
        }
      }
    )
  }

  let context: string | undefined
  function finish(turn: Frame) {
    if (context) {
      input.onEvent('notice', context)
    }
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
    if (method === 'item/tool/call') {
      const tool = readString(params, 'tool')
      const handler = tool === extensionTool.name ? input.extension : input.tool
      let reply = { success: false, text: 'Tool unavailable for this request.' }
      if (
        handler &&
        (!input.readOnly || tool === 'nexus_read_file') &&
        tool &&
        scopeMatches &&
        !params.namespace &&
        approvalId === undefined &&
        !input.signal.aborted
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
        scopeMatches &&
        approvalId === undefined &&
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
      const used = readCodexContextUsage(params, Date.now())?.used
      context =
        used?.kind === 'report'
          ? `上下文 · ${used.usedTokens} / ${used.windowTokens} Tokens · 剩余 ${Math.max(0, 100 - used.percentage)}%`
          : undefined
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
          input.onEvent('tool', trace)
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
  try {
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
        timing.ready()
        rpc.send({ method: 'initialized' })
        rpc.request('account/read', { refreshToken: false }, startThread)
      }
    )
    await rpc.done
    timing.finish()
  } finally {
    input.signal.removeEventListener('abort', abort)
    await rpc.close()
  }
}

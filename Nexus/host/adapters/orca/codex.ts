import { realpathSync } from 'node:fs'
import { redactString } from '../../../../src/shared/observability/redactor'
import {
  readRecord,
  readString
} from '../../../../src/main/codex/app-server/codex-item-field-readers'
import { startCodexServer } from './codex-stdio'
import { projectTools, type ProjectTool } from '../../domains/project-tools'

type Frame = Record<string, unknown>
type CodexInput = {
  cwd: string
  home: string
  prompt: string
  chat: boolean
  tool?: ProjectTool
  threadId?: string
  signal: AbortSignal
  onThread: (id: string) => void
  onEvent: (type: 'delta' | 'tool' | 'notice', text: string) => void
  approve: (summary: string) => Promise<boolean>
}

const review = { approvalPolicy: 'untrusted', approvalsReviewer: 'user' }

export async function runCodex(input: CodexInput): Promise<void> {
  input.signal.throwIfAborted()
  const cwd = realpathSync.native(input.cwd)
  const home = realpathSync.native(input.home)
  let threadId: string | undefined
  let turnId: string | undefined
  let approvalId: string | number | undefined
  const streamed = new Set<string>()
  const rpc = startCodexServer(home, receive)

  function startThread(result: Frame) {
    if (result.requiresOpenaiAuth !== false && !result.account) {
      throw new Error('请先在执行主机上登录 Nexus 专用的 Codex 账户')
    }
    const params = {
      cwd,
      sandbox: 'read-only',
      ...review,
      ...(input.tool && {
        developerInstructions:
          'For any file edit use only nexus_read_file then nexus_edit_file when available. Never change files through shell or apply_patch. If these tools are unavailable, explain that a new project tab is needed. After a refusal do not retry the change or seek other permissions.'
      }),
      ...(input.chat && {
        developerInstructions:
          '这是独立聊天。只根据当前对话回答，不要访问项目、调用工具或执行命令。',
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
      rpc.request(
        'thread/start',
        { ...params, ...(input.tool && { dynamicTools: projectTools }) },
        startTurn
      )
    }
  }

  function startTurn(result: Frame) {
    const sandbox = readRecord(result.sandbox)
    const id = readString(readRecord(result.thread), 'id')
    if (!id || (input.threadId && id !== input.threadId) || result.cwd !== cwd) {
      throw new Error('Codex 线程或工作目录不匹配，已取消发送')
    }
    if (
      sandbox.type !== 'readOnly' ||
      sandbox.networkAccess !== false ||
      result.approvalPolicy !== review.approvalPolicy ||
      result.approvalsReviewer !== review.approvalsReviewer
    ) {
      throw new Error('Codex 未确认只读沙箱与人工审批策略，已取消发送')
    }
    threadId = id
    input.onThread(id)
    input.onEvent(
      'notice',
      `Codex · ${redactString(readString(result, 'model') ?? '默认模型')} · ${input.tool ? '编辑需确认' : '只读'}`
    )
    rpc.request(
      'turn/start',
      {
        threadId,
        cwd,
        ...review,
        sandboxPolicy: { type: 'readOnly', networkAccess: false },
        input: [{ type: 'text', text: input.prompt, text_elements: [] }]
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
        }
      }
    )
  }

  function finish(turn: Frame) {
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
      let reply = { success: false, text: 'Tool unavailable for this request.' }
      if (
        input.tool &&
        tool &&
        scopeMatches &&
        !params.namespace &&
        approvalId === undefined &&
        !input.signal.aborted
      ) {
        approvalId = id
        reply = await input.tool(tool, params.arguments)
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
        !input.chat &&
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
    if (params.turnId !== turnId) {
      return
    }
    if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
      if (typeof params.itemId === 'string') {
        streamed.add(params.itemId)
      }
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
        input.onEvent('delta', item.text)
      } else if (item.type === 'commandExecution') {
        input.onEvent(
          'tool',
          completed
            ? `命令 · ${readString(item, 'status') ?? '结束'}${typeof item.exitCode === 'number' ? ` · ${item.exitCode}` : ''}`
            : redactString(readString(item, 'command') ?? '执行命令')
        )
        const output = readString(item, 'aggregatedOutput')
        if (completed && output) {
          input.onEvent('tool', redactString(output))
        }
      } else if (
        item.type === 'mcpToolCall' ||
        item.type === 'fileChange' ||
        item.type === 'webSearch'
      ) {
        input.onEvent(
          'tool',
          `${redactString(readString(item, 'tool') ?? item.type)} · ${completed ? '结束' : '开始'}`
        )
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
        rpc.send({ method: 'initialized' })
        rpc.request('account/read', { refreshToken: false }, startThread)
      }
    )
    await rpc.done
  } finally {
    input.signal.removeEventListener('abort', abort)
    await rpc.close()
  }
}

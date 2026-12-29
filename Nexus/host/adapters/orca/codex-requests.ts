import { redactString } from '../../../core/shared/observability/redactor'
import {
  readRecord,
  readString
} from '../../../core/main/codex/app-server/codex-item-field-readers'
import { browserName } from '../../../protocol/browser'
import { extensionTool } from '../../domains/integration-catalog'
import type { AgentInput } from './agent-input'
import { answerQuestions } from './codex-questions'
import type { startCodexServer } from './codex-stdio'
import type { trackCodexTools } from './codex-tool-trace'

type Id = number | string
type Frame = Record<string, unknown>
export function codexRequests(
  input: AgentInput,
  rpc: ReturnType<typeof startCodexServer>,
  tools: ReturnType<typeof trackCodexTools>,
  cwd: string,
  full: boolean,
  matches: (params: Frame) => boolean
) {
  const pending = new Map<Id, Frame>()
  let active: Id | undefined
  let closed = false
  let tail = Promise.resolve()

  function fail(message: string) {
    closed = true
    rpc.settle(new Error(message))
  }

  async function handle(method: unknown, params: Frame, scoped: boolean) {
    if (method === 'item/tool/requestUserInput') {
      return { answers: scoped ? await answerQuestions(input, params.questions) : {} }
    }
    if (method === 'item/tool/call') {
      const tool = readString(params, 'tool')
      const handler =
        tool === browserName
          ? input.browser
          : tool === extensionTool.name
            ? input.extension
            : input.tool
      let reply = { success: false, text: 'Tool unavailable for this request.' }
      if (
        scoped &&
        handler &&
        tool &&
        !params.namespace &&
        (!input.readOnly || tool === 'nexus_read_file')
      ) {
        reply = await handler(tool, params.arguments, tools.step(params.callId))
      }
      return { success: reply.success, contentItems: [{ type: 'inputText', text: reply.text }] }
    }
    if (method === 'item/commandExecution/requestApproval') {
      const command = readString(params, 'command')
      if (
        scoped &&
        !full &&
        !input.chat &&
        !input.readOnly &&
        command &&
        command.length <= 4096 &&
        !/[\p{Cf}\p{Cc}]/u.test(command.replace(/[\n\t]/g, '')) &&
        redactString(command) === command &&
        (params.kind === 'command' || params.kind === undefined) &&
        params.cwd === cwd &&
        !params.networkApprovalContext &&
        (!params.availableDecisions ||
          (Array.isArray(params.availableDecisions) &&
            params.availableDecisions.includes('accept')))
      ) {
        const reason = readString(params, 'reason')
        const extra = Object.values(readRecord(params.additionalPermissions)).some((p) => p != null)
        if (extra) {
          input.onEvent('notice', '无法单独核对命令附加权限，已拒绝该请求')
          return { decision: 'decline' }
        }
        const prompt = '允许 Codex 执行这条命令一次？实际权限由 Codex 沙箱策略决定。'
        const detail = reason
          ? `请求原因 · ${redactString(reason)
              .replace(/[\p{Cf}\p{Cc}]+/gu, ' ')
              .slice(0, 500)}`
          : ''
        const summary = [prompt, detail, cwd, command].filter(Boolean).join('\n')
        if (summary.length <= 4096) {
          const allow = await input.approve(summary, tools.step(params.itemId))
          return { decision: allow ? 'accept' : 'decline' }
        }
      }
      input.onEvent('notice', '命令的权限、执行范围或请求内容无法核对，已拒绝')
      return { decision: 'decline' }
    }
    if (method === 'item/fileChange/requestApproval') {
      return { decision: 'decline' }
    }
    input.onEvent('notice', '已拒绝当前模式不支持的操作')
    if (method === 'item/permissions/requestApproval') {
      return { permissions: {}, scope: 'turn' }
    }
  }

  return {
    get busy() {
      return pending.size > 0
    },
    close() {
      closed = true
    },
    resolved(id: unknown) {
      if (typeof id !== 'number' && typeof id !== 'string') {
        return
      }
      if (active === id) {
        fail('Codex 已撤回审批，请核对任务状态')
      }
      pending.delete(id)
    },
    enqueue(id: Id, method: unknown, params: Frame) {
      if (closed || input.signal.aborted) {
        return
      }
      if (pending.has(id)) {
        return fail('Codex 请求编号重复，已停止执行')
      }
      const scoped = matches(params)
      pending.set(id, params)
      tail = tail
        .then(async () => {
          if (closed || input.signal.aborted || pending.get(id) !== params) {
            return
          }
          active = id
          const result = await handle(method, params, scoped && matches(params))
          active = undefined
          if (!pending.delete(id) || closed || input.signal.aborted) {
            return
          }
          rpc.send(
            result
              ? { id, result }
              : { id, error: { code: -32601, message: 'Unsupported Codex request' } }
          )
        })
        .catch(() => fail('Codex 审批处理失败'))
    }
  }
}

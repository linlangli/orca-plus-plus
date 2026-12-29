import { historyPrompt } from '../../storage/thread-handoff'
import { redactString } from '../../../core/shared/observability/redactor'
import {
  readRecord,
  readString
} from '../../../core/main/codex/app-server/codex-item-field-readers'
import type { AgentInput } from './agent-input'
import type { startCodexServer } from './codex-stdio'
import type { codexPermissions } from './codex-permissions'
import { extensionTool } from '../../domains/integration-catalog'
import { browserInstructions, browserTool } from '../../domains/browser-actions'
import { projectTools } from '../../domains/project-tools'

type Frame = Record<string, unknown>
export function openCodexThread(
  rpc: ReturnType<typeof startCodexServer>,
  input: AgentInput,
  cwd: string,
  policy: ReturnType<typeof codexPermissions>,
  result: Frame,
  ready: (id: string, prefix: string, model?: string) => void
) {
  if (result.requiresOpenaiAuth !== false && !result.account) {
    throw new Error('请先在执行主机上登录 Nexus 专用的 Codex 账户')
  }
  const params = {
    cwd,
    model: input.model,
    ...policy.thread,
    ...(!input.chat &&
      input.askUser && { config: { features: { default_mode_request_user_input: true } } }),
    ...(input.tool && {
      developerInstructions: input.readOnly
        ? 'Read-only review. Do not change files or request elevated permissions.'
        : 'Use only nexus_create_file for new files. Before modifying or deleting an existing file always call nexus_read_file then nexus_edit_file or nexus_delete_file. Never change files through shell or apply_patch. If these tools are unavailable, explain that a new project tab is needed. After a refusal do not retry the change or seek other permissions.'
    }),
    ...(input.chat && {
      developerInstructions:
        '这是独立聊天。只根据当前对话回答，不要访问项目或执行命令。通过 nexus_extension 使用本轮明确列出的技能和 MCP 工具。',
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
  if (input.browser) {
    params.developerInstructions = [params.developerInstructions, browserInstructions]
      .filter(Boolean)
      .join('\n')
  }
  function fresh() {
    const files = input.tool
      ? projectTools.filter((t) => !input.readOnly || t.name === 'nexus_read_file')
      : []
    const dynamicTools = [
      ...files,
      ...(input.extension && !input.readOnly ? [extensionTool] : []),
      ...(input.browser ? [browserTool] : [])
    ]
    rpc.request('thread/start', { ...params, dynamicTools }, startTurn)
  }
  if (input.threadId) {
    rpc.request(
      'thread/resume',
      { ...params, threadId: input.threadId, excludeTurns: true },
      startTurn,
      undefined,
      (error) => {
        if (
          error.code !== -32600 ||
          error.message !== `no rollout found for thread id ${input.threadId}`
        ) {
          return false
        }
        input = { ...input, threadId: undefined, history: input.rebuild() }
        fresh()
        return true
      }
    )
  } else {
    fresh()
  }
  function startTurn(result: Frame) {
    const sandbox = readRecord(result.sandbox)
    const id = readString(readRecord(result.thread), 'id')
    if (!id || (input.threadId && id !== input.threadId) || result.cwd !== cwd) {
      throw new Error('Codex 线程或工作目录不匹配，已取消发送')
    }
    policy.verify(result, sandbox)
    input.onThread(id)
    input.onEvent(
      'notice',
      `Codex · ${redactString(readString(result, 'model') ?? '默认模型')} · ${policy.label}`
    )
    const sendPrompt = (prefix = '') => ready(id, prefix, readString(result, 'model') ?? undefined)
    if (!input.history.length) {
      return sendPrompt()
    }
    const items = input.history.map(({ role, text }) => ({
      type: 'message',
      role,
      content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }]
    }))
    rpc.request(
      'thread/inject_items',
      { threadId: id, items },
      () => sendPrompt(),
      undefined,
      (error) => {
        // Only a definite method refusal is safe to replace with inline context.
        if (error.code !== -32601) {
          return false
        }
        sendPrompt(historyPrompt(input.history))
        return true
      }
    )
  }
}

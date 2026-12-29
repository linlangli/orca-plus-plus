import { prepareTokenEstimate } from '../../core/shared/text/token-estimate'
import { historyPrompt } from '../storage/thread-handoff'
import { projectTool } from './project-tools'
import type { Journal } from '../storage/journal'
import type { Routing } from './routing'
import type { TextChange } from '../storage/change-log'
import { runAgy } from '../adapters/orca/agy'
import { runClaude } from '../adapters/orca/claude'
import { runCodex, type AgentInput } from '../adapters/orca/codex'
import { runRelay } from '../adapters/relay/execute'
import { engine, type ProfileInfo } from '../../protocol/profiles'
import type { ContextReport, Selection } from '../../protocol/routing'
const codex = (input: AgentInput) => runCodex(input)
const runners = {
  chatgpt: codex,
  responses: codex,
  antigravity: runAgy,
  anthropic: runClaude,
  relay: runRelay
}
export function executionPlan(
  { provider }: ProfileInfo,
  choice: Selection,
  target: { chat: boolean; canEdit: boolean }
) {
  const agent = engine(provider, choice)
  const chat = target.chat && (!choice.chatEdit || choice.readOnly || agent === 'Gemini CLI')
  return {
    chat,
    editable:
      !chat && agent !== 'Gemini CLI' && (target.chat || target.canEdit || agent === 'Claude Code'),
    runAgent: runners[provider]
  }
}

export async function dispatchTurn(
  journal: Journal,
  routing: Routing,
  target: NonNullable<ReturnType<Journal['begin']>>,
  choice: Selection,
  turn: Pick<
    AgentInput,
    | 'browser'
    | 'onEvent'
    | 'onReady'
    | 'previews'
    | 'approve'
    | 'askUser'
    | 'signal'
    | 'images'
    | 'prompt'
  > & {
    sessionId: string
    runId: string
    edit: (change: TextChange, step?: number) => Promise<boolean>
    cancel: () => void
  }
) {
  const { sessionId, runId, signal, prompt, onEvent, approve, onReady, images } = turn
  await prepareTokenEstimate()
  signal.throwIfAborted()
  const profile = routing.registry.get(choice.profile)
  const agent = engine(profile.provider, choice)
  const { editable, runAgent, chat } = executionPlan(profile, choice, target)
  const extensions = journal.integrations.prepare(
    sessionId,
    prompt,
    signal,
    onEvent,
    approve,
    !choice.readOnly && ['Claude Code', 'Codex'].includes(agent)
  )
  const browser =
    !choice.readOnly && ['Claude Code', 'Codex'].includes(agent) ? turn.browser : undefined
  const nativeProject =
    !target.chat &&
    editable &&
    !choice.readOnly &&
    !!choice.fullAccess &&
    ['Claude Code', 'Codex'].includes(agent)
  const toolScope =
    agent === 'Codex'
      ? [
          chat
            ? 'chat'
            : nativeProject
              ? 'native'
              : choice.readOnly
                ? 'read'
                : editable
                  ? 'managed'
                  : 'legacy',
          extensions.invoke ? 'extensions' : 'base',
          ...(browser ? ['browser'] : [])
        ].join('/')
      : agent === 'Claude Code'
        ? nativeProject
          ? 'native'
          : 'managed'
        : agent === 'Antigravity'
          ? chat || choice.readOnly
            ? 'sandbox'
            : 'project'
          : undefined
  const request = target.context + extensions.prefix + prompt
  const {
    threadId: previous,
    history,
    rebuild,
    markPending,
    compacted
  } = target.prepareContext(request, images?.length ?? 0, toolScope)
  if (compacted) {
    onEvent('notice', '已自动压缩上下文，完整记录仍保存在本会话中')
  }
  const inline = agent === 'Codex' || agent === 'Antigravity' ? '' : historyPrompt(history)
  let threadId: string | undefined
  let usage: ContextReport | undefined
  await runAgent(
    {
      key: routing.registry.key(profile),
      endpoint: profile.endpoint,
      home: routing.directory(choice.profile),
      ...choice,
      cwd: target.cwd,
      threadId: previous,
      history,
      rebuild,
      images,
      chat,
      signal,
      onReady,
      onEvent,
      approve,
      previews: turn.previews,
      askUser: turn.askUser,
      prompt: inline + request,
      browser,
      extension: choice.readOnly ? undefined : extensions.invoke,
      nativeProject,
      tool:
        editable && !nativeProject && agent !== 'Antigravity'
          ? projectTool(target.cwd, turn.edit)
          : undefined,
      markPending,
      onSpend: (sent, received, model) =>
        journal.threads.record(
          runId,
          { profile: choice.profile, agent, model: model ?? choice.model },
          sent,
          received
        ),
      onContext: (report) => {
        usage = report
      },
      onThread: (id) => {
        if (agent === 'Codex' || agent === 'Antigravity') {
          markPending()
        }
        threadId = id
      }
    },
    turn.cancel,
    (edit) => journal.changes.recordExternal(runId, edit)
  )
  signal.throwIfAborted()
  if (!threadId) {
    throw new Error('执行器未返回会话标识，请核对本轮结果')
  }
  return {
    profile: choice.profile,
    agent,
    id: threadId,
    editTools: editable,
    toolScope,
    model: choice.model,
    usage
  }
}

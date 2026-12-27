import { runAgy } from '../adapters/orca/agy'
import { runClaude } from '../adapters/orca/claude'
import { runCodex, type AgentInput } from '../adapters/orca/codex'
import { runRelay } from '../adapters/relay/execute'
import { engine, type ProfileInfo } from '../../protocol/profiles'
import type { Selection } from '../../protocol/routing'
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

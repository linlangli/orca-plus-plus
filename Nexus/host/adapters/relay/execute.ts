import { modelAgent, type RelayAgent } from '../../../protocol/profiles'
import { runClaude } from '../orca/claude'
import { runCodex, type AgentInput } from '../orca/codex'
import { startBridge } from './bridge'
import { baseUrl } from './transport'
import { runGemini } from './gemini'

export async function runRelay(input: AgentInput & { agent?: RelayAgent }, cancel: () => void) {
  const { model, endpoint, key, home, signal } = input
  if (!key || !model || !endpoint) {
    throw new Error('请配置中转站和模型')
  }
  const agent = modelAgent(input)
  if (agent === 'claude') {
    return runClaude({ ...input, endpoint: baseUrl(endpoint) }, cancel)
  }
  const bridge = await startBridge({ model, key, endpoint, home }, agent, signal)
  try {
    const local = { ...input, key: bridge.key, endpoint: bridge.endpoint }
    await (agent === 'gemini' ? runGemini(local) : runCodex(local, bridge.endpoint))
  } catch (error) {
    if (bridge.error()) {
      throw new Error(bridge.error())
    }
    throw error
  } finally {
    bridge.close()
  }
}

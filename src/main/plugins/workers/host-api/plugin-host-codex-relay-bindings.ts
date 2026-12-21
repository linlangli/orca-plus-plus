import { PLUGIN_HOST_API } from '../../../../shared/plugins/workers/plugin-host-api'
import type { listPromptRelays } from '../../../codex-accounts/codex-relays'
import type { relayPromptUsage, setRelayPrompt } from '../../../codex-accounts/relay-prompts'
import { bind, type PluginHostMethodContext } from './plugin-host-method-bind'
import { PluginHostCallError } from './plugin-host-call-scope'

export type PluginCodexRelayServices = {
  list: typeof listPromptRelays
  usage: typeof relayPromptUsage
  set: typeof setRelayPrompt
}

async function relayServices({ services, scope }: PluginHostMethodContext, includeList = true) {
  const prompts = services.codexRelays
  if (!prompts || !scope.signal) {
    throw new PluginHostCallError('unavailable', 'Codex relays require an Orca desktop worker')
  }
  const relays = includeList ? await prompts.list() : []
  scope.assertActive()
  scope.signal.throwIfAborted()
  return { prompts, relays }
}

export const PLUGIN_CODEX_RELAY_HANDLERS = {
  'codexRelays.list': bind(PLUGIN_HOST_API['codexRelays.list'], async (_params, ctx) => {
    const { prompts, relays } = await relayServices(ctx)
    return { relays, ...prompts.usage(ctx.pluginId) }
  }),
  'codexRelays.setPrompt': bind(PLUGIN_HOST_API['codexRelays.setPrompt'], async (params, ctx) => {
    const { prompts, relays } = await relayServices(ctx, params.relayIds.length > 0)
    const available = new Set(relays.map((row) => row.id))
    if (params.relayIds.some((id) => !available.has(id))) {
      throw new PluginHostCallError('invalid_params', 'Relay unavailable. Refresh the relay list.')
    }
    if (params.relayIds.length && !params.rule) {
      throw new PluginHostCallError(
        'invalid_params',
        'A prompt rule is required for selected relays.'
      )
    }
    prompts.set(ctx.pluginId, ctx.scope, params.relayIds, params.rule)
    return { ok: true as const }
  })
}

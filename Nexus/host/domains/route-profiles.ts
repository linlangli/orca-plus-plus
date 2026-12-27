import { models } from './codex-defaults'
import { agyModels } from '../adapters/orca/agy-models'
import type { Profiles } from './profiles'
import type { RouteState } from '../../protocol/routing'
type Options = RouteState['profiles'][number]['models']
export function routeProfiles(
  registry: Profiles,
  catalogs: Map<string, Options>
): RouteState['profiles'] {
  return registry
    .list()
    .filter((p) => !p.disabled)
    .map((p) => {
      const { id, name, provider } = p
      function catalog(): Options {
        if (provider === 'antigravity') {
          return agyModels(registry.agyCatalog.get(id) ?? [])
        }
        if (provider === 'chatgpt') {
          return catalogs.get(id) ?? models(registry.directory(id))
        }
        return p.models.map((model) => ({
          id: model,
          levels:
            provider === 'responses' || (provider === 'relay' && /^(gpt-|o[1-9])/i.test(model))
              ? ['low', 'medium', 'high', 'xhigh']
              : /^claude-(?:opus|sonnet)-4-[6-9]/i.test(model)
                ? ['low', 'medium', 'high', 'max']
                : []
        }))
      }
      return { id, name, provider, models: catalog() }
    })
}

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { effort, type Selection } from '../../protocol/routing'
const catalog = z.object({
  models: z.array(
    z.object({
      slug: z.string(),
      visibility: z.string().optional(),
      supported_reasoning_levels: z.array(z.object({ effort: z.string() }))
    })
  )
})
export function models(home: string) {
  try {
    const cache = catalog.parse(JSON.parse(readFileSync(join(home, 'models_cache.json'), 'utf8')))
    return cache.models
      .filter((m) => m.visibility !== 'hide' && /^[a-zA-Z0-9._-]{1,96}$/.test(m.slug))
      .map((m) => ({
        id: m.slug,
        levels: m.supported_reasoning_levels.flatMap((l) => {
          const level = effort.safeParse(l.effort)
          return level.success ? [level.data] : []
        })
      }))
  } catch {
    return []
  }
}
export function defaults(home: string): Selection {
  const file = join(home, 'config.toml')
  if (!existsSync(file)) {
    return { profile: 'default' }
  }
  const config = readFileSync(file, 'utf8').split(/^\s*\[/m, 1)[0]
  const model = config.match(/^model\s*=\s*"([a-zA-Z0-9._-]+)"/m)?.[1]
  const level = effort.safeParse(config.match(/^model_reasoning_effort\s*=\s*"(\w+)"/m)?.[1])
  return { profile: 'default', model, effort: level.success ? level.data : undefined }
}

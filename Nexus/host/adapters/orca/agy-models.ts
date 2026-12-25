import { readRecord } from '../../../../src/main/codex/app-server/codex-item-field-readers'
import { parseAntigravityLevelModelId } from '../../../../src/shared/agent-session/options/catalog-providers/agent-session-option-catalog-antigravity'
import { modelId } from '../../../protocol/profiles'
import { effort, type RouteState } from '../../../protocol/routing'
export function agyModels(ids: string[]) {
  const models: RouteState['profiles'][number]['models'] = []
  for (const id of ids) {
    if (!modelId.safeParse(id).success) {
      continue
    }
    const variant = parseAntigravityLevelModelId(id)
    const level = effort.safeParse(variant?.level)
    const family = variant && level.success ? variant.family : id
    let model = models.find((m) => m.id === family)
    if (!model) {
      model = { id: family, levels: [] }
      models.push(model)
    }
    if (level.success && !model.levels.includes(level.data)) {
      model.levels.push(level.data)
    }
  }
  return models
}
export function choose(ids: string[], current: unknown, model: string, level?: string) {
  const found = ids.find((id) => {
    const v = parseAntigravityLevelModelId(id)
    return v?.family === model && v.level === level
  })
  if (found) {
    return found
  }
  if (!level && ids.includes(model)) {
    return model
  }
  if (
    !level &&
    typeof current === 'string' &&
    ids.includes(current) &&
    parseAntigravityLevelModelId(current)?.family === model
  ) {
    return current
  }
  const fallback = ids.find((id) => parseAntigravityLevelModelId(id)?.family === model)
  if (!level && fallback) {
    return fallback
  }
  throw new Error('Antigravity 模型或推理等级不可用，请刷新账户后重选')
}

export function availableIds(models: Record<string, unknown>) {
  return Array.isArray(models.availableModels)
    ? models.availableModels.flatMap((m) => {
        const id = modelId.safeParse(readRecord(m).modelId)
        return id.success ? [id.data] : []
      })
    : []
}

import { isRecord } from '../../../../shared/validation/record'
import type { AgentSessionOptionChoice } from '../../../../shared/agent-session/agent-session-wire'
import type { AgentSessionModelOption } from '../../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import { codexFastServiceTier, readCodexServiceTiers } from './codex-structured-service-tier'

const MODEL_PAGE_LIMIT = 100
const MAX_MODEL_PAGES = 20

function record(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function effortLabel(value: string): string {
  return value === 'xhigh'
    ? 'Extra high'
    : value === 'minimal'
      ? 'Minimal'
      : `${value.charAt(0).toUpperCase()}${value.slice(1)}`
}

function effortChoice(value: unknown): AgentSessionOptionChoice | null {
  const row = record(value)
  const effort = text(row?.reasoningEffort)
  if (!effort) {
    return null
  }
  const description = text(row?.description)
  return {
    value: effort,
    label: effortLabel(effort),
    ...(description ? { description } : {})
  }
}

function modelOption(value: unknown): AgentSessionModelOption | null {
  const row = record(value)
  if (!row) {
    return null
  }
  const id = text(row.model) ?? text(row.id)
  const label = text(row.displayName) ?? id
  if (!id || !label || row.hidden === true) {
    return null
  }
  const description = text(row.description)
  const defaultEffort = text(row.defaultReasoningEffort)
  const efforts = Array.isArray(row.supportedReasoningEfforts)
    ? row.supportedReasoningEfforts
        .map(effortChoice)
        .filter((choice): choice is AgentSessionOptionChoice => choice !== null)
    : []
  const serviceTiers = readCodexServiceTiers(row)
  return {
    id,
    label,
    ...(description ? { description } : {}),
    isDefault: row.isDefault === true,
    ...(defaultEffort ? { defaultEffort } : {}),
    declaredDefaultEffort: defaultEffort ?? null,
    efforts,
    ...(!Array.isArray(row.supportedReasoningEfforts) ||
    efforts.length !== row.supportedReasoningEfforts.length
      ? { effortsKnown: false as const }
      : {}),
    ...(serviceTiers
      ? { serviceTiers, supportsFastMode: codexFastServiceTier({ serviceTiers }) !== undefined }
      : {})
  }
}

export type CodexModelPages = {
  models: AgentSessionModelOption[]
  /** False when a page was malformed, a row unreadable, or the page cap cut the listing short. */
  complete: boolean
}

/** Pages `model/list` (hidden rows excluded) through any transport's request. */
export async function listCodexModelPages(
  request: (params: Record<string, unknown>) => Promise<unknown>
): Promise<CodexModelPages> {
  const models: AgentSessionModelOption[] = []
  const seen = new Set<string>()
  let cursor: string | null = null
  let complete = true
  for (let page = 0; page < MAX_MODEL_PAGES; page += 1) {
    const response = record(
      await request({
        limit: MODEL_PAGE_LIMIT,
        includeHidden: false,
        ...(cursor ? { cursor } : {})
      })
    )
    if (!Array.isArray(response?.data)) {
      complete = false
    }
    const rows = Array.isArray(response?.data) ? response.data : []
    for (const row of rows) {
      const parsed = modelOption(row)
      if (!parsed && record(row)?.hidden !== true) {
        complete = false
      }
      if (parsed && !seen.has(parsed.id)) {
        seen.add(parsed.id)
        models.push(parsed)
      }
    }
    if (
      response?.nextCursor !== null &&
      response?.nextCursor !== undefined &&
      !text(response.nextCursor)
    ) {
      complete = false
    }
    cursor = text(response?.nextCursor)
    if (!cursor) {
      break
    }
  }
  return { models, complete: complete && cursor === null }
}

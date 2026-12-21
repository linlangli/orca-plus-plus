import { basename } from 'node:path'
import { isCodexRelayId, type RelayProbe } from '../../shared/agent-accounts/codex/codex-relay'
import type { AgentModelCatalogResolvedProbe } from '../native-chat/agent-model-catalog/agent-model-catalog-discovery'
import { cancelUnreadResponseBody } from '../lib/unread-response-body'
import { readBoundedResponseText } from '../lib/bounded-response-text'
import { codexRelayHome, relayCredentials } from './codex-relays'

const pending = new Map<string, Promise<RelayProbe>>()
const cache = new Map<string, RelayProbe>()
const modelIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:/@+-]{0,199}$/

export async function relayThreadModels(id: string, selected?: string): Promise<string[]> {
  const cached = cache.get(codexRelayHome(id))
  const listing = cached?.status === 'ready' ? cached : await probeRelay(id)
  const models = new Set(listing.models)
  if (selected && modelIdPattern.test(selected)) {
    models.add(selected)
  }
  return [...models].sort()
}

function result(
  status: RelayProbe['status'],
  models: string[] = [],
  httpStatus?: number
): RelayProbe {
  return { status, models, checkedAt: Date.now(), ...(httpStatus ? { httpStatus } : {}) }
}

function modelIds(value: unknown, key: string): string[] | null {
  const entries = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && 'data' in value
      ? value.data
      : null
  if (!Array.isArray(entries)) {
    return null
  }
  const ids = new Set<string>()
  for (const row of entries) {
    const id = typeof row === 'string' ? row : row?.id
    if (
      typeof id === 'string' &&
      modelIdPattern.test(id) &&
      id !== key &&
      (key.length < 8 || !id.includes(key))
    ) {
      ids.add(id)
    }
  }
  return entries.length && !ids.size ? null : [...ids]
}

async function listModels(id: string): Promise<RelayProbe> {
  const credentials = await relayCredentials(id).catch(() => null)
  if (!credentials) {
    return result('secret')
  }
  const { baseUrl, key } = credentials
  const signal = AbortSignal.timeout(8000)
  try {
    const response = await fetch(`${baseUrl}/models`, {
      signal,
      redirect: 'manual',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }
    })
    if (!response.ok) {
      await cancelUnreadResponseBody(response)
      const code = response.status
      return result(
        code === 401 || code === 403 ? 'auth' : code === 429 ? 'rateLimit' : 'http',
        [],
        code
      )
    }
    try {
      const body = await readBoundedResponseText(response, 2 * 1024 * 1024, 'Model list too large')
      const ids = modelIds(JSON.parse(body), key)
      return ids ? result(ids.length ? 'ready' : 'empty', ids) : result('invalid')
    } catch {
      return result(signal.aborted ? 'timeout' : 'invalid')
    }
  } catch {
    return result(signal.aborted ? 'timeout' : 'network')
  }
}

export async function probeRelay(id: string, refresh = false): Promise<RelayProbe> {
  const home = codexRelayHome(id)
  const current = pending.get(home)
  if (current) {
    return current
  }
  const saved = cache.get(home)
  if (
    !refresh &&
    saved &&
    Date.now() - saved.checkedAt < (saved.status === 'ready' ? 60000 : 10000)
  ) {
    return saved
  }
  const request = listModels(id)
  pending.set(home, request)
  try {
    const next = await request
    if (cache.size >= 64) {
      cache.clear()
    }
    cache.set(home, next)
    return next
  } finally {
    pending.delete(home)
  }
}

export function relayCatalogProbe(home: string): AgentModelCatalogResolvedProbe | null {
  const id = basename(home)
  if (!isCodexRelayId(id) || codexRelayHome(id) !== home) {
    return null
  }
  return {
    identity: { relay: id },
    run: async (signal) => {
      signal?.throwIfAborted()
      const listing = await probeRelay(id)
      signal?.throwIfAborted()
      if (listing.status !== 'ready') {
        throw new Error('Relay model listing unavailable')
      }
      return {
        origin: 'probe',
        complete: true,
        models: listing.models.map((model) => ({
          id: model,
          label: model,
          isDefault: false,
          efforts: [],
          effortsKnown: false
        }))
      }
    }
  }
}

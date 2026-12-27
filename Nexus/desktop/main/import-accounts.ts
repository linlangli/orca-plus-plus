import { safeStorage } from 'electron'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { storage } from '../../host/adapters/orca/storage-location'
import type { Command } from '../../protocol'
import {
  endpoint,
  importSummary,
  modelId,
  profileAction,
  profileInfo,
  providerProbe
} from '../../protocol/profiles'

const row = z.object({
  name: profileInfo.shape.name,
  id: z.string().regex(/^relay-[a-f0-9-]+$/i),
  baseUrl: endpoint,
  sealed: z.string().max(32768)
})
const base = (value: string) => new URL(value).href.replace(/\/+$/, '').replace(/\/v1$/, '')
async function relays() {
  const root = storage()
  if (!root) {
    return []
  }
  const file = join(root, 'codex-relays', 'providers.json')
  const stat = await lstat(file).catch(() => undefined)
  if (!stat?.isFile() || stat.size > 1024 * 1024) {
    return []
  }
  return z
    .array(z.unknown())
    .max(100)
    .parse(JSON.parse(await readFile(file, 'utf8')))
    .flatMap((value) => {
      const parsed = row.safeParse(value)
      return parsed.success ? [parsed.data] : []
    })
}

export async function importAccounts(call: (command: Command) => Promise<unknown>, renew?: string) {
  const rows = renew ? [] : await relays().catch(() => [])
  const summary = await call({ method: 'importOrca', renew })
    .then((r) => importSummary.parse(r))
    .catch((error) => {
      if (!rows.length) {
        throw error
      }
      return importSummary.parse({ imported: 0, skipped: 1, duplicates: 0 })
    })
  if (!rows.length) {
    return summary
  }
  const list = profileInfo.array()
  let existing = list.parse(await call({ method: 'profiles', action: { kind: 'list' } }))
  summary.pendingRelays = []
  summary.relays = 0
  for (const { name, baseUrl, id, sealed } of rows) {
    if (existing.some((p) => p.endpoint && base(p.endpoint) === base(baseUrl) && p.name === name)) {
      summary.duplicates++
      continue
    }
    try {
      const result = await safeStorage.decryptStringAsync(Buffer.from(sealed, 'base64'))
      const auth = z
        .object({ id: z.literal(id), baseUrl: z.literal(baseUrl), key: z.string() })
        .parse(JSON.parse(result.result))
      const input = providerProbe.parse({ provider: 'relay', endpoint: baseUrl, key: auth.key })
      const models = modelId
        .array()
        .parse(await call({ method: 'probeProvider', input }))
        .slice(0, 80)
      const action = profileAction.parse({ ...input, kind: 'addApi', name, models })
      existing = list.parse(await call({ method: 'profiles', action }))
      summary.relays++
    } catch {
      summary.pendingRelays.push({ name, endpoint: baseUrl })
    }
  }
  return summary
}

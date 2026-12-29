import { z } from 'zod'
import {
  postUrl,
  radarSources,
  radarSnapshot,
  type RadarResult,
  type RadarSnapshot
} from '../../protocol/reset-radar'
import type { Database } from '../adapters/orca/runtime'

const timestamp = z.iso.datetime({ offset: true }).transform((v) => Date.parse(v))
const event = z.object({
  id: z.string(),
  reset_type: z.enum(['regular', 'banked']),
  announced_at: timestamp,
  text: z.string(),
  source: z
    .object({ type: z.string(), author: z.string().nullish(), url: z.string().nullish() })
    .nullish(),
  translation: z.object({ text: z.string() }).nullish()
})
function normalize(e: z.infer<typeof event>) {
  return {
    id: e.id,
    at: e.announced_at,
    banked: e.reset_type === 'banked',
    observed: e.source?.type === 'observed',
    text: (e.translation?.text || e.text).slice(0, 1600),
    url: postUrl.safeParse(e.source?.url).data
  }
}
const envelope = z.object({
  stale: z.literal(false).optional(),
  fetched_at: timestamp.optional(),
  meta: z.object({ generated_at: timestamp }).optional(),
  time_assessment: z
    .object({ timeline_relation: z.object({ retires_current_schedule: z.boolean() }).nullish() })
    .nullish(),
  provenance: z.object({ watch_expired: z.boolean().nullish() }).optional()
})
const status = envelope.extend({
  data: z.object({
    latest_reset: event.nullable(),
    scheduled_reset: event.extend({ scheduled_for: timestamp.nullish() }).nullable(),
    active_watch: z
      .object({
        expires_at: timestamp.nullish(),
        reset_chance_percent: z.number().min(0).max(100).nullish(),
        text: z.string().nullish()
      })
      .nullish()
  })
})
const records = envelope.extend({ data: z.array(event).min(1).max(100) })
const minute = 60000
async function read(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, redirect: 'error', credentials: 'omit' })
  if (!response.ok || !response.body) {
    throw new Error('社区数据不可用')
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.byteLength
    if (size > 2_000_000) {
      throw new Error('社区响应过大')
    }
    chunks.push(Buffer.from(chunk))
  }
  const data: unknown = JSON.parse(Buffer.concat(chunks).toString())
  return data
}
async function collect(source: RadarSnapshot['source'], prior?: RadarSnapshot) {
  const signal = AbortSignal.timeout(7500)
  const [info, rows] = await Promise.all([
    read(`${source}/api/v1/status`, signal).then((v) => status.parse(v)),
    read(`${source}/api/v1/resets?limit=100`, signal).then((v) => records.parse(v))
  ])
  const now = Date.now()
  const updated = info.fetched_at ?? info.meta?.generated_at ?? 0
  if (updated < now - 15 * minute || updated > now + 5 * minute) {
    throw new Error('社区数据已过期')
  }
  const { latest_reset: latest, scheduled_reset: plan, active_watch: watch } = info.data
  const merged = new Map(prior?.history.map((e) => [e.id, e]))
  for (const row of latest ? [latest, ...rows.data] : rows.data) {
    if (row.source?.author && row.source.author !== 'thsottiaux') {
      continue
    }
    const item = normalize(row)
    const old = merged.get(item.id)
    if (source === radarSources[1] && old) {
      item.text = old.text
    }
    merged.set(item.id, item)
  }
  const history = Array.from(merged.values()).sort((a, b) => b.at - a.at)
  const scheduled =
    plan &&
    (!plan.source?.author || plan.source.author === 'thsottiaux') &&
    !info.time_assessment?.timeline_relation?.retires_current_schedule &&
    !history.some(
      (e) =>
        e.id === plan.id ||
        (e.banked === (plan.reset_type === 'banked') && e.at > plan.announced_at)
    )
      ? {
          ...normalize(plan),
          original: plan.text.slice(0, 1600),
          deadline: plan.scheduled_for ?? undefined
        }
      : undefined
  return radarSnapshot.parse({
    source,
    updated,
    synced: now,
    history,
    scheduled,
    watch:
      watch?.expires_at && watch.expires_at > now && !info.provenance?.watch_expired
        ? {
            expires: watch.expires_at,
            chance: watch.reset_chance_percent ?? undefined,
            text: (watch.text ?? '').slice(0, 1600)
          }
        : undefined
  })
}

export class ResetRadar {
  private current?: RadarSnapshot
  private running?: Promise<RadarResult>
  private retryAt = 0
  private failures = 0
  constructor(private db: Database) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS reset_radar (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)'
    )
    const row = db.prepare('SELECT payload FROM reset_radar WHERE id=1').get()
    if (typeof row?.payload === 'string') {
      try {
        this.current = radarSnapshot.safeParse(JSON.parse(row.payload)).data
      } catch {
        this.current = undefined
      }
    }
  }
  read(force: boolean): Promise<RadarResult> {
    if (this.running) {
      return this.running
    }
    const now = Date.now()
    if (!force && now < this.retryAt) {
      return Promise.resolve({
        snapshot: this.current,
        stale: this.failures > 0,
        retryAt: this.retryAt
      })
    }
    this.running = this.sync().finally(() => {
      this.running = undefined
    })
    return this.running
  }
  private async sync(): Promise<RadarResult> {
    for (const source of radarSources) {
      try {
        const snapshot = await collect(source, this.current)
        this.db
          .prepare('INSERT OR REPLACE INTO reset_radar(id,payload) VALUES(1,?)')
          .run(JSON.stringify(snapshot))
        this.current = snapshot
        this.failures = 0
        this.retryAt = Date.now() + (snapshot.scheduled ? 5 : 15) * minute
        return { snapshot, stale: false, retryAt: this.retryAt }
      } catch {
        continue
      }
    }
    this.retryAt = Date.now() + Math.min(60, 2 ** this.failures++) * minute
    return { snapshot: this.current, stale: true, retryAt: this.retryAt }
  }
}

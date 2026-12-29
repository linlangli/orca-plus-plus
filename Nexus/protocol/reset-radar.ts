import { z } from 'zod'

export const radarSources = ['https://tibo.cc', 'https://codex-resets.com'] as const
export const tiboProfile = 'https://x.com/thsottiaux'
export const postUrl = z.string().regex(/^https:\/\/x\.com\/thsottiaux\/status\/\d+$/)
export const radarLink = z.union([z.enum(radarSources), z.literal(tiboProfile), postUrl])
const item = z.object({
  id: z.string().min(1).max(100),
  at: z.number(),
  banked: z.boolean(),
  observed: z.boolean(),
  text: z.string().max(1600),
  url: postUrl.optional()
})
export const radarSnapshot = z.object({
  source: z.enum(radarSources),
  synced: z.number(),
  updated: z.number(),
  history: z.array(item).min(1),
  scheduled: item
    .extend({ original: z.string().max(1600).optional(), deadline: z.number().optional() })
    .optional(),
  watch: z
    .object({
      expires: z.number(),
      chance: z.number().min(0).max(100).optional(),
      text: z.string().max(1600)
    })
    .optional()
})
export const radarResult = z.object({
  snapshot: radarSnapshot.optional(),
  stale: z.boolean(),
  retryAt: z.number()
})
export type RadarSnapshot = z.infer<typeof radarSnapshot>
export type RadarResult = z.infer<typeof radarResult>
export type RadarItem = z.infer<typeof item>

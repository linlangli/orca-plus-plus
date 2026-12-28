import { z } from 'zod'
import { profileId, tokenRecord } from './profiles'

export const detailLimit = 2000
const timestamp = z.int().positive()
export const tokenQuery = z
  .strictObject({
    starts: z.array(timestamp).min(1).max(14),
    end: timestamp,
    bucket: z.int().min(-1),
    profile: profileId.optional(),
    limit: z.int().min(1).max(detailLimit),
    breakdown: z.boolean()
  })
  .refine(
    ({ starts, bucket, end }) =>
      bucket < starts.length &&
      end - starts[0] <= 31 * 86400000 &&
      starts.every((v, i) => v < (starts[i + 1] ?? end))
  )
export type TokenQuery = z.infer<typeof tokenQuery>
const count = z.int().nonnegative()
const bar = z.object({ input: count, output: count, count })
const groups = z.array(z.object({ key: z.string().nullable(), total: count }))
export const tokenReport = z.object({
  profiles: z.array(profileId),
  bars: z.array(bar),
  rows: z.array(tokenRecord).max(detailLimit),
  groups: z.object({ profile: groups, model: groups, project: groups })
})
export type TokenReport = z.infer<typeof tokenReport>

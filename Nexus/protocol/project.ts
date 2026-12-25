import { z } from 'zod'
export const projectSettings = z.strictObject({
  memory: z.string().max(4000),
  shareFiles: z.boolean(),
  version: z.number().int().nonnegative()
})
export type ProjectSettings = z.infer<typeof projectSettings>
export const projectAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('read') }),
  z.strictObject({ kind: z.literal('save'), settings: projectSettings }),
  z.strictObject({ kind: z.literal('invite'), botId: z.uuid() })
])
export type ProjectAction = z.infer<typeof projectAction>

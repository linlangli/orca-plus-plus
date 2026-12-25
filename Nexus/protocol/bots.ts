import { z } from 'zod'
// Each host stores one private chat per bot under its reserved operation ID.
export const codexBotId = '279d5510-1751-437d-9456-81591b078f28'

export const botSettings = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^\r\n]+$/),
  avatar: z
    .string()
    .trim()
    .max(16)
    .refine((value) => Array.from(new Intl.Segmenter().segment(value)).length <= 1),
  disabled: z.boolean().optional(),
  memory: z.string().trim().max(4000).optional(),
  instructions: z.string().trim().max(4000)
})
export type BotSettings = z.infer<typeof botSettings>
export const botAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('create'), settings: botSettings }),
  z.strictObject({ kind: z.literal('read'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('edit'), id: z.uuid(), settings: botSettings }),
  z.strictObject({ kind: z.literal('remove'), id: z.uuid(), runId: z.uuid().nullable() })
])
export type BotAction = z.infer<typeof botAction>

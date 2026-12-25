import { z } from 'zod'
export const projectSettings = z.strictObject({
  workspaceMemory: z.string().max(4000).optional(),
  memory: z.string().max(4000),
  shareFiles: z.boolean(),
  version: z.number().int().nonnegative()
})
export type MemoryEntry = {
  tree: boolean
  version: number
  text: string
  source: string
  time: number
}
export type ProjectSettings = z.infer<typeof projectSettings>
export const projectAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('read') }),
  z.strictObject({
    kind: z.literal('save'),
    settings: projectSettings,
    source: z.string().max(160).optional(),
    treeSource: z.string().max(160).optional()
  }),
  z.strictObject({ kind: z.literal('invite'), botId: z.uuid() })
])
export type ProjectAction = z.infer<typeof projectAction>

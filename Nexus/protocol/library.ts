import { z } from 'zod'
export const icons = ['folder', 'code', 'book', 'box', 'globe', 'layers'] as const
export const tones = ['default', 'primary', 'success', 'warning', 'destructive'] as const
export const appearance = z.object({ icon: z.enum(icons), tone: z.enum(tones) })
export type Appearance = z.infer<typeof appearance>
export const libraryAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('style'), style: appearance }),
  z.strictObject({
    kind: z.literal('sessions'),
    ids: z.array(z.uuid()).min(1).max(500),
    archive: z.boolean()
  }),
  z.strictObject({ kind: z.literal('deleteSession'), id: z.uuid(), runId: z.uuid().nullable() }),
  z.strictObject({ kind: z.literal('remove') }),
  z.strictObject({ kind: z.literal('restore') }),
  z.strictObject({
    kind: z.literal('relocate'),
    previous: z.string().min(1),
    path: z.string().min(1)
  })
])
export type LibraryAction = z.infer<typeof libraryAction>

import { z } from 'zod'
const dimensions = {
  cols: z.number().int().min(2).max(800),
  rows: z.number().int().min(1).max(400)
}
export const terminalRequest = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('start'), workspace: z.uuid(), ...dimensions }),
  z.strictObject({ kind: z.literal('write'), text: z.string().max(65536) }),
  z.strictObject({ kind: z.literal('resize'), ...dimensions }),
  z.strictObject({ kind: z.literal('consumed'), size: z.number().int().positive() }),
  z.strictObject({ kind: z.literal('close') })
])
export type TerminalRequest = z.infer<typeof terminalRequest>
export type TerminalOutput = { id: string; text?: string; exit?: number }

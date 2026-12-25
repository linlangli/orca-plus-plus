import { z } from 'zod'
import { maxFileBytes, maxPathLength } from './files'
const path = z.string().min(1).max(maxPathLength)
const text = z.string().max(maxFileBytes)
const stamp = z.string().length(64)
export const workAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('create'), path, text }),
  z.strictObject({ kind: z.literal('edit'), path, stamp, text }),
  z.strictObject({ kind: z.literal('rename'), path, stamp, to: path }),
  z.strictObject({ kind: z.literal('delete'), path, stamp }),
  z.strictObject({ kind: z.literal('find'), query: z.string().trim().min(1).max(180) }),
  z.strictObject({ kind: z.literal('status') }),
  z.strictObject({ kind: z.literal('stage'), path, stamp }),
  z.strictObject({ kind: z.literal('unstage'), path, stamp }),
  z.strictObject({ kind: z.literal('discard'), path, stamp }),
  z.strictObject({ kind: z.literal('commit'), stamp, message: z.string().trim().min(1).max(4000) }),
  z.strictObject({
    kind: z.enum(['switch', 'branch', 'removeBranch']),
    name: z.string().min(1).max(200),
    stamp
  })
])
export type WorkAction = z.infer<typeof workAction>
export const workResult = z.object({
  branch: z.string().optional(),
  branches: z.array(z.string()).optional(),
  staged: z.array(path).optional(),
  stamp: stamp.optional(),
  hits: z.array(z.object({ path, line: z.number(), text: z.string() })).optional(),
  truncated: z.boolean().optional(),
  message: z.string().optional()
})
export type WorkResult = z.infer<typeof workResult>

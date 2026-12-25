import { z } from 'zod'

export const maxEntries = 300
export const maxPathLength = 1024
export const maxFileBytes = 128 * 1024
export const maxFileResults = 30
const path = z.string().min(1).max(maxPathLength)

export const fileQuery = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('list'), path: path.optional() }),
  z.strictObject({ kind: z.literal('search'), query: z.string().trim().min(1).max(256) }),
  z.strictObject({ kind: z.literal('read'), path }),
  z.strictObject({ kind: z.literal('changes') }),
  z.strictObject({ kind: z.literal('diff'), path, scope: z.enum(['index', 'working']).optional() })
])
export type FileQuery = z.infer<typeof fileQuery>

const entry = z.strictObject({ name: path, isDirectory: z.boolean() })
const change = z.strictObject({
  path,
  staged: z.boolean().optional(),
  unstaged: z.boolean().optional(),
  status: z.enum(['added', 'deleted', 'modified', 'conflict'])
})
export type FileChange = z.infer<typeof change>

export const fileResult = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('list'),
    entries: z.array(entry).max(maxEntries),
    truncated: z.boolean()
  }),
  z.strictObject({
    kind: z.literal('search'),
    paths: z.array(path).max(maxFileResults),
    truncated: z.boolean()
  }),
  z.strictObject({
    kind: z.literal('read'),
    digest: z.string().length(64),
    content: z.string().max(maxFileBytes),
    redacted: z.boolean()
  }),
  z.strictObject({
    kind: z.literal('changes'),
    entries: z.array(change).max(maxEntries),
    truncated: z.boolean(),
    isRepository: z.boolean()
  }),
  z.strictObject({
    kind: z.literal('diff'),
    digest: z.string().length(64),
    content: z.string().max(3 * maxFileBytes),
    redacted: z.boolean()
  })
])
export type FileResult = z.infer<typeof fileResult>

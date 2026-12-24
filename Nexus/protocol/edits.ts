import { z } from 'zod'

export const reviewTarget = z.strictObject({
  runId: z.uuid(),
  approvalId: z.uuid().optional(),
  replaceRevision: z.number().int().positive().optional()
})
export type ReviewTarget = z.infer<typeof reviewTarget>
export const editReview = z.strictObject({
  action: z.enum(['apply', 'undo', 'redo']),
  stamp: z.string(),
  files: z
    .array(
      z.strictObject({
        path: z.string(),
        operation: z.enum(['create', 'modify', 'delete']),
        patch: z.string(),
        concurrent: z.string().optional(),
        lastWriter: z.string().optional(),
        replaceRevision: z.number().int().positive().optional(),
        conflict: z.string().optional()
      })
    )
    .min(1)
})
export type EditReview = z.infer<typeof editReview>
export type EditAction = EditReview['action']
export const reviewResult = z.strictObject({
  completed: z.array(z.string()),
  skipped: z.array(z.string()),
  failed: z.string().optional()
})
export type ReviewResult = z.infer<typeof reviewResult>

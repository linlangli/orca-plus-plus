import { z } from 'zod'
import { maxSelections } from './merge-history'

const cutoff = z.strictObject({
  id: z.uuid(),
  sequence: z.number().int().positive(),
  title: z.string().max(80).optional()
})
export const mergeSource = cutoff.extend({ title: z.string(), summary: z.boolean().optional() })
export type MergeSource = z.infer<typeof mergeSource>

export const mergeInput = z.strictObject({
  workspaceId: z.uuid(),
  title: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^\r\n]+$/),
  mode: z.enum(['full', 'summary']),
  sources: z
    .array(cutoff)
    .min(2)
    .max(maxSelections)
    .refine(
      (list) => new Set(list.map((item) => item.id)).size === list.length,
      '请勿重复选择来源会话'
    )
})
export type MergeInput = z.infer<typeof mergeInput>

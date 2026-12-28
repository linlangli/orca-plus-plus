import { z } from 'zod'
export const eventTypes = [
  'user',
  'steer',
  'delta',
  'tool',
  'notice',
  'approval',
  'edit',
  'change',
  'decision',
  'error',
  'done'
] as const

export const commandPreviews = z
  .array(
    z.object({
      step: z.int().positive(),
      elapsed: z.int().nonnegative(),
      output: z.string().max(4096),
      cut: z.boolean(),
      partial: z.boolean()
    })
  )
  .max(4)
  .optional()

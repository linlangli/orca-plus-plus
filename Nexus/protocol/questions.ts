import { z } from 'zod'

const label = z.string().trim().min(1).max(240)
export const questions = z
  .array(
    z.object({
      id: z.string().min(1).max(128),
      header: z.string().max(128),
      question: z.string().trim().min(1).max(1200),
      isOther: z.boolean().default(false),
      isSecret: z.literal(false).default(false),
      options: z
        .array(z.object({ label, description: z.string().max(800) }))
        .max(8)
        .nullish()
    })
  )
  .min(1)
  .max(5)
  .refine((items) => new Set(items.map((q) => q.id)).size === items.length)
export type Question = z.infer<typeof questions>[number]
export const decision = z.union([
  z.boolean(),
  z.array(z.string().trim().min(1).max(2000)).min(1).max(5)
])
export type Decision = z.infer<typeof decision>

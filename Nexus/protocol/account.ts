import { agyLoginLink } from '../core/main/antigravity/antigravity-sign-in-url'
import { z } from 'zod'

export const deviceLoginUrl = 'https://auth.openai.com/codex/device'
export const accountAction = z.enum(['status', 'login', 'cancel', 'usage', 'secondary'])
export type AccountAction = z.infer<typeof accountAction>

const label = z.string().min(1).max(254)
export const accountState = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('pending'),
    label,
    url: z
      .string()
      .refine((url) => url === deviceLoginUrl || !!agyLoginLink(url))
      .optional(),
    userCode: z.literal('').or(z.string().regex(/^[A-Z0-9]{3,6}-[A-Z0-9]{3,6}$/))
  }),
  z.strictObject({
    status: z.enum(['signedOut', 'signedIn', 'unavailable', 'external']),
    label,
    remaining: z.number().min(0).max(100).optional(),
    minutes: z.number().optional(),
    limits: z
      .array(
        z.strictObject({
          remaining: z.number().min(0).max(100),
          minutes: z.number().optional(),
          reset: z.number().optional()
        })
      )
      .max(2)
      .optional(),
    detail: z.string().max(160).optional()
  })
])
export type AccountState = z.infer<typeof accountState>

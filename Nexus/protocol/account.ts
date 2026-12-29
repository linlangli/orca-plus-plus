import { agyLoginLink } from '../core/main/antigravity/antigravity-sign-in-url'
import { z } from 'zod'

export const deviceLoginUrl = 'https://auth.openai.com/codex/device'
export const accountAction = z.enum([
  'status',
  'login',
  'deviceLogin',
  'cancel',
  'usage',
  'secondary'
])
export type AccountAction = z.infer<typeof accountAction>

export type LoginAction = Extract<AccountAction, 'login' | 'deviceLogin'>
export function isLogin(action?: AccountAction): action is LoginAction {
  return action === 'login' || action === 'deviceLogin'
}

export function isCodexBrowserUrl(value?: string | null) {
  if (!value?.startsWith('https://auth.openai.com/oauth/authorize?')) {
    return false
  }
  const callbacks = new URL(value).searchParams.getAll('redirect_uri')
  return (
    callbacks.length === 1 &&
    /^http:\/\/(localhost|127\.0\.0\.1):145[57]\/auth\/callback$/.test(callbacks[0])
  )
}

const label = z.string().min(1).max(254)
export const accountState = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('pending'),
    label,
    url: z
      .string()
      .refine((url) => url === deviceLoginUrl || isCodexBrowserUrl(url) || !!agyLoginLink(url))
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

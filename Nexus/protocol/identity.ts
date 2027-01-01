import { z } from 'zod'

export const avatars = ['', '🌱', '🪐', '🐋', '🌙', '🐈'] as const
export const details = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u),
  avatar: z.enum(avatars).or(
    z
      .string()
      .max(128000)
      .regex(/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/)
  )
})
const password = z
  .string()
  .min(8)
  .max(256)
  .refine((value) => !!value.trim())
export const identityAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('read') }),
  details.extend({ kind: z.literal('create'), password }),
  details.extend({ kind: z.literal('edit') }),
  z.strictObject({ kind: z.literal('password'), current: password, password })
])
export type IdentityAction = z.infer<typeof identityAction>
export type Identity = z.infer<typeof details> & { uid: string }

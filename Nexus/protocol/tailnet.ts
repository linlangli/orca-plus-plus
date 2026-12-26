import { z } from 'zod'

export const nexusPort = 47821
export const networkControl = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('status') }),
  z.strictObject({ kind: z.literal('upgrade') }),
  z.strictObject({ kind: z.literal('invitePhone'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('cancelPhone'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('toggle'), enabled: z.boolean() }),
  z.strictObject({ kind: z.enum(['approve', 'revoke']), deviceId: z.uuid() })
])
export type NetworkControl = z.infer<typeof networkControl>
export type Computer = {
  name: string
  address: string
  dns: string
  os: string
  path: string
  online: boolean
}
export const networkVersion = 3
export const accessState = z.object({
  networkVersion: z.number().optional(),
  outdated: z.boolean().optional(),
  enabled: z.boolean(),
  address: z.string().optional(),
  error: z.string().optional(),
  managed: z.boolean(),
  phoneError: z.string().optional(),
  invitation: z.object({ url: z.string(), expires: z.number(), id: z.uuid() }).optional(),
  devices: z.array(
    z.object({
      deviceId: z.uuid(),
      name: z.string(),
      status: z.enum(['pending', 'paired', 'invited']),
      phone: z.boolean().optional(),
      online: z.boolean().optional(),
      code: z.string().optional()
    })
  )
})
export type AccessState = z.infer<typeof accessState>

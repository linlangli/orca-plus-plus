import { z } from 'zod'

export const pairingMinutes = [5, 15, 30, 60, 1440] as const
const duration = z.literal(pairingMinutes)
export type PairingMinutes = z.infer<typeof duration>

export const nexusPort = 47821
export const networkControl = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('status') }),
  z.strictObject({ kind: z.literal('upgrade') }),
  z.strictObject({ kind: z.literal('refreshLink'), minutes: duration.optional() }),
  z.strictObject({ kind: z.literal('toggle'), enabled: z.boolean() }),
  z.strictObject({
    kind: z.literal('approve'),
    deviceId: z.uuid(),
    code: z.string().regex(/^\d{6}$/)
  }),
  z.strictObject({ kind: z.literal('revoke'), deviceId: z.uuid() })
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
export const networkVersion = 25
export function confirmationCode(hash: string) {
  return String(Number.parseInt(hash.slice(0, 12), 16) % 1000000).padStart(6, '0')
}
export const accessState = z.object({
  networkVersion: z.number().optional(),
  outdated: z.boolean().optional(),
  enabled: z.boolean(),
  address: z.string().optional(),
  error: z.string().optional(),
  managed: z.boolean(),
  serveSetup: z.string().optional(),
  phoneError: z.string().optional(),
  invitation: z
    .object({ url: z.string(), expires: z.number(), minutes: duration.optional() })
    .optional(),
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

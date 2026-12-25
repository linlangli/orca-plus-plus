import { z } from 'zod'

export const nexusPort = 47821
export const networkControl = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('status') }),
  z.strictObject({ kind: z.literal('upgrade') }),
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
export type AccessState = {
  outdated?: boolean
  enabled: boolean
  address?: string
  error?: string
  managed: boolean
  devices: {
    deviceId: string
    name: string
    status: 'pending' | 'paired' | 'invited'
    code?: string
  }[]
}

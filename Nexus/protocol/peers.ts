import { z } from 'zod'

export const peerName = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .regex(/^[\p{L}\p{N}\p{M}_ -]+$/u)
  .refine((name) => !/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(name))

export const peerAction = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('pair'),
    name: peerName,
    offer: z.string().trim().min(1).max(1024)
  }),
  z.strictObject({ kind: z.literal('connect'), address: z.string().trim().min(1).max(254) }),
  z.strictObject({ kind: z.literal('check'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('cancel'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('rename'), name: peerName, next: peerName }),
  z.strictObject({ kind: z.literal('delete'), name: peerName }),
  z.strictObject({ kind: z.literal('disconnect'), name: peerName }),
  z.strictObject({ kind: z.literal('reconnect'), name: peerName })
])
export type PeerAction = z.infer<typeof peerAction>
export type PeerEntry = { name: string; paused: boolean }
export type Pairing = { deviceId: string; code: string; expires: number; name?: string }

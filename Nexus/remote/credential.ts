import { isIPv4 } from 'node:net'
import { z } from 'zod'
import { classifyNetworkSource } from '../../src/main/runtime/rpc/transports/websocket/source-admission/network-source-class'
import { isExchangeDeviceToken } from '../../src/shared/remote-runtime/pairing/ticket-exchange-contract'

export function isTailnet(ip: string | undefined) {
  return !!ip && isIPv4(ip) && classifyNetworkSource(ip) === 'tailnet'
}

export function isLocalAddress(ip: string | undefined): ip is string {
  if (!ip || !isIPv4(ip)) {
    return false
  }
  const source = classifyNetworkSource(ip)
  return source === 'private' || source === 'loopback'
}

const credential = z.strictObject({
  kind: z.enum(['offer', 'connection']),
  host: z.string().refine((ip) => isLocalAddress(ip) || isTailnet(ip)),
  port: z.number().int().min(1).max(65535),
  key: z
    .base64()
    .length(44)
    .refine((key) => Buffer.from(key, 'base64').length === 32),
  deviceId: z.uuid(),
  token: z.string().refine(isExchangeDeviceToken)
})

export type Credential = z.infer<typeof credential>

export function encodeCredential(value: Credential): string {
  return `nexus-v1.${Buffer.from(JSON.stringify(value)).toString('base64url')}`
}

export function decodeCredential(input: string, kind: Credential['kind']): Credential {
  if (input.length <= 1024 && /^nexus-v1\.[\w-]+$/.test(input)) {
    try {
      const parsed = credential.safeParse(
        JSON.parse(Buffer.from(input.slice(9), 'base64url').toString())
      )
      if (parsed.success && parsed.data.kind === kind) {
        return parsed.data
      }
    } catch {
      // Never echo credential material in parse errors.
    }
  }
  throw new Error('Nexus 配对凭证无效')
}

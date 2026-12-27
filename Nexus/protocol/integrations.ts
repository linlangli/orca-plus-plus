import { z } from 'zod'
const id = z.uuid()
const label = z.string().trim().min(1).max(100)
const scope = z.union([z.literal('global'), id])
export const server = z.strictObject({
  name: label,
  transport: z.enum(['http', 'stdio']),
  address: z.string().trim().min(1).max(2000),
  args: z.array(z.string().max(2048)).max(64),
  token: z.string().max(8192)
})
export type ServerConfig = z.infer<typeof server> & {
  env?: Record<string, string>
  headers?: Record<string, string>
}
const permission = z.enum(['ask', 'allow', 'deny'])
export type Permission = z.infer<typeof permission>
export const integrationAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('importOrca') }),
  z.strictObject({ kind: z.literal('list'), session: id.optional(), bot: id.optional() }),
  z.strictObject({ kind: z.literal('preview'), source: z.string().trim().min(1).max(2048) }),
  z.strictObject({ kind: z.literal('test'), server }),
  z.strictObject({ kind: z.literal('install'), ticket: id, scope, enabled: z.boolean() }),
  z.strictObject({ kind: z.literal('refresh'), id, token: z.string().min(1).max(8192).optional() }),
  z.strictObject({ kind: z.literal('remove'), id }),
  z.strictObject({
    kind: z.literal('configure'),
    id,
    enabled: z.boolean().optional(),
    scope: scope.optional(),
    tool: z.object({ name: label, permission }).optional()
  }),
  z.strictObject({ kind: z.literal('assign'), id, bot: id, on: z.boolean() }),
  z.strictObject({ kind: z.literal('toggle'), id, session: id, on: z.boolean() }),
  z.strictObject({ kind: z.literal('reset'), session: id })
])
export type IntegrationAction = z.infer<typeof integrationAction>
export type Integration = {
  id: string
  kind: 'skill' | 'mcp'
  name: string
  description: string
  source: string
  scope: string
  enabled: boolean
  tools: { name: string; description: string; permission: Permission }[]
  history: Record<
    string,
    {
      calls: number
      duration: number
      failures: number
      estimatedTokens?: number
      measuredCalls?: number
    }
  >
  calls: number
  duration: number
  failed: boolean
  active: boolean
  files: string[]
}
export type IntegrationView = {
  items: Integration[]
  targets: { id: string; name: string; bot: boolean }[]
  preview?: Integration
  report?: { skills: number; servers: number; existing: number; notes: string[] }
}

import { z } from 'zod'

export const profileId = z.union([z.literal('default'), z.literal('secondary'), z.uuid()])
export const modelId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._/:+-]{0,127}$/)
export const provider = z.enum(['chatgpt', 'responses', 'anthropic'])
const name = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .refine((value) => Array.from(value).every((c) => c.charCodeAt(0) >= 32))
const endpoint = z
  .string()
  .max(512)
  .refine((value) => {
    try {
      const u = new URL(value)
      return (
        !u.username &&
        !u.password &&
        !u.search &&
        !u.hash &&
        (u.protocol === 'https:' ||
          (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)))
      )
    } catch {
      return false
    }
  })
export const profileInfo = z.strictObject({
  id: profileId,
  name,
  provider,
  archived: z.boolean(),
  models: z.array(modelId).max(80),
  endpoint: endpoint.optional()
})
const secret = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .regex(/^[!-~]+$/)
export const profileAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('list') }),
  z.strictObject({ kind: z.literal('add'), name, provider: z.literal('chatgpt') }),
  z.strictObject({
    kind: z.literal('addApi'),
    name,
    provider: z.enum(['responses', 'anthropic']),
    endpoint,
    models: z.array(modelId).min(1).max(80),
    key: secret
  }),
  z.strictObject({
    kind: z.literal('editApi'),
    id: z.uuid(),
    name,
    key: secret.optional(),
    models: z.array(modelId).min(1).max(80)
  }),
  z.strictObject({ kind: z.literal('rename'), id: profileId, name }),
  z.strictObject({ kind: z.literal('archive'), id: profileId, archived: z.boolean() })
])
export type ProfileAction = z.infer<typeof profileAction>
export type ProfileInfo = z.infer<typeof profileInfo>
export function engine(provider?: ProfileInfo['provider']) {
  return provider === 'anthropic' ? 'Claude Code' : 'Codex'
}
export const sourceOf = (id: string) => (id === 'default' ? 'usage' : id)

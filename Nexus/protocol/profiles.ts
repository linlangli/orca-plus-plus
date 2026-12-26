import { z } from 'zod'

export const profileId = z.union([z.literal('default'), z.literal('secondary'), z.uuid()])
export const modelId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._/:+-]{0,127}$/)
export const provider = z.enum(['chatgpt', 'responses', 'anthropic', 'antigravity'])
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
export const profileIcon = z.enum(['user', 'work', 'code', 'star', 'rocket', 'bot'])
const icon = profileIcon.optional()
export const profileInfo = z.strictObject({
  id: profileId,
  name,
  icon,
  provider,
  keyAuth: z.boolean().optional(),
  archived: z.boolean(),
  disabled: z.boolean().optional(),
  models: z.array(modelId).max(80),
  endpoint: endpoint.optional()
})
export const accountOverview = z.strictObject({
  preferred: profileId,
  timing: z
    .object({ startup: z.number(), prepare: z.number(), first: z.number(), total: z.number() })
    .optional()
})
export type AccountOverview = z.infer<typeof accountOverview>
export const proxyAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('read') }),
  z.strictObject({ kind: z.literal('save'), url: z.string().max(512) }),
  z.strictObject({ kind: z.literal('test'), url: z.string().max(512) })
])
export type ProxyAction = z.infer<typeof proxyAction>
export const importSummary = z.strictObject({
  selected: z.boolean().optional(),
  updated: z.int().nonnegative().optional(),
  imported: z.int().nonnegative(),
  duplicates: z.int().nonnegative(),
  skipped: z.int().nonnegative()
})
const secret = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .regex(/^[!-~]+$/)
export const providerProbe = z.strictObject({
  id: z.uuid().optional(),
  provider: z.enum(['responses', 'anthropic']),
  endpoint,
  key: secret.optional(),
  model: modelId.optional()
})
export type ProviderProbe = z.infer<typeof providerProbe>
export const profileAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('list') }),
  z.strictObject({ kind: z.literal('enable'), id: profileId, enabled: z.boolean() }),
  z.strictObject({
    kind: z.literal('add'),
    name,
    icon,
    provider: z.enum(['chatgpt', 'antigravity']),
    key: secret.optional()
  }),
  z.strictObject({
    kind: z.literal('addApi'),
    name,
    icon,
    provider: z.enum(['responses', 'anthropic']),
    endpoint,
    models: z.array(modelId).min(1).max(80),
    key: secret
  }),
  z.strictObject({
    kind: z.literal('editApi'),
    id: z.uuid(),
    name,
    icon,
    key: secret.optional(),
    models: z.array(modelId).min(1).max(80)
  }),
  z.strictObject({ kind: z.literal('rename'), id: profileId, name, icon }),
  z.strictObject({ kind: z.literal('delete'), id: z.union([z.literal('secondary'), z.uuid()]) })
])
export type ProfileAction = z.infer<typeof profileAction>
export type ProfileInfo = z.infer<typeof profileInfo>
export function engine(provider?: ProfileInfo['provider']) {
  return provider === 'antigravity'
    ? 'Antigravity'
    : provider === 'anthropic'
      ? 'Claude Code'
      : 'Codex'
}
export const sourceOf = (id: string) => (id === 'default' ? 'usage' : id)

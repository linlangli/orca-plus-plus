import { z } from 'zod'

export const profileId = z.union([z.literal('default'), z.literal('secondary'), z.uuid()])
export const modelId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._/:+-]{0,127}$/)
export const provider = z.enum(['chatgpt', 'responses', 'anthropic', 'relay', 'antigravity'])
const name = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .refine((value) => Array.from(value).every((c) => c.charCodeAt(0) >= 32))
export const endpoint = z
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
export const tokenRecord = z.object({
  runId: z.uuid(),
  profile: profileId,
  agent: z.string(),
  model: z.string(),
  at: z.number(),
  input: z.number().int().nonnegative(),
  output: z.number().int().nonnegative(),
  project: z.string().nullable(),
  title: z.string()
})
export type TokenRecord = z.infer<typeof tokenRecord>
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
  relays: z.int().nonnegative().optional(),
  pendingRelays: z.array(z.object({ name, endpoint })).optional(),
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
  provider: z.enum(['responses', 'anthropic', 'relay']),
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
    provider: z.enum(['chatgpt', 'antigravity', 'anthropic']),
    key: secret.optional()
  }),
  z.strictObject({
    kind: z.literal('addApi'),
    name,
    icon,
    provider: z.enum(['responses', 'anthropic', 'relay']),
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
export const relayAgent = z.enum(['auto', 'codex', 'claude', 'gemini'])
export type RelayAgent = z.infer<typeof relayAgent>
type Picked = { model?: string; agent?: RelayAgent }
export function modelAgent({ model, agent }: Picked) {
  if (agent && agent !== 'auto') {
    return agent
  }
  const name = model?.split('/').pop() ?? ''
  if (/^claude(?:$|[-.:_])/i.test(name)) {
    return 'claude'
  }
  if (/^gemini(?:$|[-.:_])/i.test(name)) {
    return 'gemini'
  }
  return 'codex'
}
export function engine(provider?: ProfileInfo['provider'], choice: Picked = {}) {
  if (provider === 'relay') {
    return { claude: 'Claude Code', gemini: 'Gemini CLI', codex: 'Codex' }[modelAgent(choice)]
  }
  return provider === 'antigravity'
    ? 'Antigravity'
    : provider === 'anthropic'
      ? 'Claude Code'
      : 'Codex'
}
export function claudeLogin(profile: ProfileInfo) {
  return profile.provider === 'anthropic' && profile.keyAuth === false && !profile.endpoint
}
export function mixedRelay(profile: ProfileInfo) {
  return (
    profile.provider === 'anthropic' &&
    profile.name.endsWith(' · Claude') &&
    profile.models.some((id) => modelAgent({ model: id }) !== 'claude') &&
    profile.models.some((id) => modelAgent({ model: id }) === 'claude')
  )
}
export const sourceOf = (id: string) => (id === 'default' ? 'usage' : id)

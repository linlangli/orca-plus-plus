import { z } from 'zod'
import { isCodexRelayId } from '../../agent-accounts/codex/codex-relay'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { spec, WORKER_ONLY } from './plugin-host-method-spec'

export const PLUGIN_CODEX_RELAYS_SINCE = '1.4.290'

const id = lazyZodSchema(() => z.string().refine(isCodexRelayId))
const rule = lazyZodSchema(() =>
  z.strictObject({
    mode: z.enum(['replace', 'append', 'prepend', 'strip']),
    prompt: z.string().max(2 * 1024 * 1024),
    reminders: z.enum(['off', 'behavior', 'all']),
    stripTags: z.array(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.:-]{0,99}$/)).max(256),
    debug: z.boolean().default(false)
  })
)

export type CodexRelayPromptRule = z.output<typeof rule>

export const PLUGIN_CODEX_RELAYS_API = {
  'codexRelays.list': spec({
    summary:
      'Lists saved Codex relay IDs, names and protocols, plus this worker’s prompt counts. No addresses, credentials or conversations.',
    since: 11,
    scope: 'desktop',
    capability: 'relays:prompt',
    mutation: false,
    surfaces: WORKER_ONLY,
    params: lazyZodSchema(() => z.strictObject({}).optional()),
    result: lazyZodSchema(() =>
      z.object({
        relays: z.array(z.object({ id, name: z.string(), chatCompletions: z.boolean() })),
        calls: z.number().int().nonnegative(),
        changed: z.number().int().nonnegative()
      })
    )
  }),
  'codexRelays.setPrompt': spec({
    summary:
      'Replaces this worker’s prompt rule for the specified Codex relays. An empty list clears it. Rules expire when the worker stops.',
    since: 11,
    scope: 'desktop',
    capability: 'relays:prompt',
    mutation: true,
    surfaces: WORKER_ONLY,
    params: lazyZodSchema(() => z.strictObject({ relayIds: z.array(id), rule: rule.optional() })),
    result: lazyZodSchema(() => z.object({ ok: z.literal(true) }))
  })
}

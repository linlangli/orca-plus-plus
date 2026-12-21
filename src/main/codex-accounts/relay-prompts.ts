import type { CodexRelayPromptRule } from '../../shared/plugins/workers/plugin-host-api-codex-relays'
import type { PluginHostCallScope } from '../plugins/workers/host-api/plugin-host-call-scope'

type Binding = {
  ids: Set<string>
  rule?: CodexRelayPromptRule
  scope: PluginHostCallScope
  calls: number
  changed: number
  release(): void
}

const bindings = new Map<string, Binding>()

function current(pluginId: string) {
  const entry = bindings.get(pluginId)
  try {
    entry?.scope.signal?.throwIfAborted()
    entry?.scope.assertActive()
    return entry
  } catch {
    entry?.release()
    return undefined
  }
}

export function relayPromptUsage(pluginId: string) {
  const entry = current(pluginId)
  return { calls: entry?.calls ?? 0, changed: entry?.changed ?? 0 }
}

function owner(id: string) {
  for (const pluginId of bindings.keys()) {
    const entry = current(pluginId)
    if (entry?.ids.has(id)) {
      return entry
    }
  }
  return undefined
}

export function setRelayPrompt(
  pluginId: string,
  scope: PluginHostCallScope,
  ids: string[],
  rule?: CodexRelayPromptRule
) {
  const signal = scope.signal
  if (!signal || signal.aborted) {
    throw new Error('Relay prompts require a live worker')
  }
  scope.assertActive()
  const previous = current(pluginId)
  for (const id of ids) {
    const other = owner(id)
    if (other && other !== previous) {
      throw new Error('Another plugin already handles this relay')
    }
  }
  const entry: Binding = {
    ids: new Set(ids),
    rule,
    scope,
    ...relayPromptUsage(pluginId),
    release() {
      signal.removeEventListener('abort', entry.release)
      if (bindings.get(pluginId) === entry) {
        bindings.delete(pluginId)
      }
    }
  }
  previous?.release()
  bindings.set(pluginId, entry)
  signal.addEventListener('abort', entry.release, { once: true })
}

export function relayPromptState(id: string) {
  const entry = owner(id)
  if (!entry?.rule) {
    return undefined
  }
  const rule = entry.rule
  return {
    options: {
      enabled: true,
      mode: rule.mode,
      system_prompt: rule.prompt,
      replace_reminders: rule.reminders,
      strip_tags: rule.stripTags,
      debug: rule.debug
    },
    log: (line: string) => entry.scope.log?.(line.slice(0, 3000)),
    count(_agent: string, changed: boolean) {
      entry.calls++
      if (changed) {
        entry.changed++
      }
    }
  }
}

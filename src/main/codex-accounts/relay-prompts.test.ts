import { expect, it } from 'vitest'
import type { CodexRelayPromptRule } from '../../shared/plugins/workers/plugin-host-api-codex-relays'
import { relayPromptState, setRelayPrompt } from './relay-prompts'

it('only applies a relay rule for the lifetime of its approved worker', () => {
  const first = new AbortController()
  const next = new AbortController()
  const plugin = 'local.prompt-override'
  const rule: CodexRelayPromptRule = {
    mode: 'append',
    prompt: 'one',
    reminders: 'off',
    stripTags: [],
    debug: false
  }
  const scope = (controller: AbortController) => ({
    signal: controller.signal,
    assertActive: () => controller.signal.throwIfAborted()
  })
  try {
    setRelayPrompt(plugin, scope(first), ['selected'], rule)
    expect(relayPromptState('other')).toBeUndefined()
    setRelayPrompt(plugin, scope(next), ['selected'], { ...rule, prompt: 'two' })
    first.abort()
    expect(relayPromptState('selected')?.options.system_prompt).toBe('two')
    next.abort()
    expect(relayPromptState('selected')).toBeUndefined()
  } finally {
    first.abort()
    next.abort()
  }
})

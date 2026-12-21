import { modeFor, promptFor } from './engine/prompt-override.mjs'
import { reminderPolicy, stripTagsFor } from './engine/reminders.mjs'

function codexRule(options) {
  if (!options.enabled || (options.agents.length && !options.agents.includes('codex'))) {
    return
  }
  const prompt = promptFor(options, 'codex')
  const mode = modeFor(options, 'codex', options.mode)
  if (mode !== 'strip' && !prompt) {
    return
  }
  return {
    mode,
    prompt,
    stripTags: stripTagsFor(options, 'codex'),
    reminders: reminderPolicy(options.replace_reminders),
    debug: options.debug
  }
}

export function orcaRelays(orca, config, counted) {
  const { host, storage } = orca
  const available = host.has?.('codexRelays.list') && host.has('codexRelays.setPrompt')
  const key = 'codex.relayIds'
  let relays = []
  let selected = []
  let error = ''
  let usage = { calls: 0, changed: 0 }
  let active = false

  async function read() {
    const latest = await host.call('codexRelays.list')
    if (latest.calls > usage.calls) {
      counted(latest.calls - usage.calls, latest.changed - usage.changed)
    }
    usage = { calls: latest.calls, changed: latest.changed }
    relays = latest.relays
    const saved = await storage.get(key)
    selected = relays
      .filter(({ id }) => Array.isArray(saved) && saved.includes(id))
      .map(({ id }) => id)
    if (Array.isArray(saved) && selected.length !== saved.length) {
      await storage.set(key, selected)
    }
  }

  async function apply(ids) {
    const rule = codexRule(config.options)
    const relayIds = rule ? ids : []
    if (active || relayIds.length || error) {
      await host.call('codexRelays.setPrompt', { relayIds, ...(relayIds.length ? { rule } : {}) })
    }
    active = relayIds.length > 0
    error = ''
  }

  return {
    summary() {
      if (!available) {
        return null
      }
      return {
        relays: relays.map((row) => ({ ...row, selected: selected.includes(row.id) })),
        count: selected.length,
        active,
        error
      }
    },
    async refresh(force = false) {
      if (!available) {
        return
      }
      try {
        const before = selected
        await read()
        if (force || error || selected.join() !== before.join()) {
          await apply(selected)
        }
      } catch {
        if (force && active) {
          await host
            .call('codexRelays.setPrompt', { relayIds: [] })
            .then(() => {
              active = false
            })
            .catch(() => {})
        }
        error = '无法同步 Orca 中转站。请检查插件授权后刷新。'
      }
    },
    async toggle({ id, checked }) {
      if (!available || typeof checked !== 'boolean') {
        throw new Error('请升级 Orca 个人版后重试。')
      }
      await read()
      if (!relays.some((item) => item.id === id)) {
        throw new Error('该中转站已移除，请刷新列表。')
      }
      const ids = selected.filter((item) => item !== id)
      if (checked) {
        ids.push(id)
      }
      await apply(ids)
      try {
        await storage.set(key, ids)
        selected = ids
      } catch (cause) {
        await apply(selected)
        throw cause
      }
    }
  }
}

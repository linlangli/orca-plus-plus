import { test } from 'vitest'
import assert from 'node:assert/strict'
import { settingsStore } from '../../../plugins/prompt-override/settings.mjs'

test('an interrupted multi-part save keeps the previous complete rules active after restart', async () => {
  const records = new Map()
  let failed = false
  const storage = {
    get: async (key) => records.get(key),
    keys: async () => [...records.keys()],
    delete: async (key) => records.delete(key),
    set: async (key, value) => {
      if (failed && key.endsWith('.1')) {
        throw new Error('full')
      }
      records.set(key, value)
    }
  }
  const settings = await settingsStore(storage)
  const ctx = { panel: { id: 'editor' } }
  const save = (system_prompt) =>
    settings.write(
      {
        text: JSON.stringify({ enabled: true, system_prompt }),
        revision: settings.read().revision,
        offset: 0,
        done: true
      },
      ctx
    )
  await save('original')
  failed = true
  await assert.rejects(save('文'.repeat(50000)), /full/)
  assert.equal(settings.options.system_prompt, 'original')
  assert.equal((await settingsStore(storage)).options.system_prompt, 'original')
})

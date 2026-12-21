import { randomUUID } from 'node:crypto'
import { normalize } from './options.mjs'

const maxBytes = 2 * 1024 * 1024
const chunkSize = 40000

// Commit the index last. A failed write or worker restart must leave the previous version usable.
export async function settingsStore(storage) {
  let index = await storage.get('options.index')
  const name = (version, i) => `options.${version}.${i}`
  let data = ''
  if (index) {
    for (let i = 0; i < index.count; i++) {
      const part = await storage.get(name(index.revision, i))
      if (typeof part !== 'string') {
        throw new Error('已保存的配置不完整。')
      }
      data += part
    }
  }
  let active = normalize(index ? JSON.parse(data) : {})
  let serialized = JSON.stringify(active)
  const drafts = new Map()

  async function clean() {
    const prefix = `options.${index?.revision}.`
    for (const key of await storage.keys()) {
      if (key.startsWith('options.') && key !== 'options.index' && !key.startsWith(prefix)) {
        await storage.delete(key)
      }
    }
  }

  return {
    get options() {
      return active
    },
    read({ offset = 0, revision } = {}) {
      const id = index?.revision ?? ''
      if (offset && revision !== id) {
        throw new Error('配置已变化，请重新读取。')
      }
      const text = serialized.slice(offset, offset + 120000)
      return { revision: id, text, done: offset + text.length === serialized.length }
    },
    async write({ text, offset, revision, done }, { panel }) {
      if ((index?.revision ?? '') !== revision) {
        throw new Error('设置已在别处更新，请重新读取后再保存。')
      }
      const previous = offset === 0 ? '' : drafts.get(panel.id)
      if (typeof previous !== 'string' || previous.length !== offset || typeof text !== 'string') {
        throw new Error('配置传输中断，请重新保存。')
      }
      const next = previous + text
      drafts.delete(panel.id)
      if (Buffer.byteLength(next) > maxBytes) {
        throw new Error('提示词配置总大小超过 2 MiB。')
      }
      if (!done) {
        if (drafts.size >= 4) {
          drafts.delete(drafts.keys().next().value)
        }
        drafts.set(panel.id, next)
        return { saved: false }
      }
      const parsed = normalize(JSON.parse(next))
      const json = JSON.stringify(parsed)
      const fresh = { revision: randomUUID(), count: Math.ceil(json.length / chunkSize) }
      await clean()
      for (let i = 0; i < fresh.count; i++) {
        await storage.set(name(fresh.revision, i), json.slice(i * chunkSize, (i + 1) * chunkSize))
      }
      await storage.set('options.index', fresh)
      index = fresh
      active = parsed
      serialized = json
      await clean().catch(() => {})
      return { saved: true, revision: index.revision }
    }
  }
}

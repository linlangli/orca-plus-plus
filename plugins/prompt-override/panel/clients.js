import { dirty, field, get, labels, list, message } from './controls.js'

const rows = new Map()
let calls = {}
let connected = []

function syncRow(f) {
  const own = f('source').value === 'own'
  const active = get('all').checked || f('selected').checked
  const strip = (f('mode').value || get('mode').value) === 'strip'
  f('selected').disabled = get('all').checked
  f('text').hidden = !own
  f('stripNote').hidden = !strip
  f('tags').hidden = !f('customTags').checked
  f('label').parentElement.hidden = !active
  const parts = []
  if (f('mode').value) {
    parts.push(f('mode').selectedOptions[0].text)
  }
  if (f('source').value === 'skip' || (own && !f('text').value)) {
    if (!strip) {
      parts.push('跳过')
    }
  } else if (own) {
    parts.push('专属提示词')
  }
  if (f('customTags').checked) {
    parts.push('独立标签')
  }
  f('label').textContent = parts.join(' · ') || '使用公共设置'
}

export function syncScope() {
  get('scope').textContent = get('all').checked
    ? '可以为单个客户端覆盖公共设置。'
    : '仅处理勾选的客户端。保存后，未勾选的客户端将移除专属提示词。'
  for (const f of rows.values()) {
    syncRow(f)
  }
}

function create(id, options) {
  if (
    rows.has(id) ||
    !/^[a-z0-9][a-z0-9._+-]{0,79}$/.test(id) ||
    ['auto', 'constructor', 'prototype'].includes(id)
  ) {
    return
  }
  const row = get('clientTemplate').content.firstElementChild.cloneNode(true)
  const f = field(row)
  rows.set(id, f)
  const label = labels[id] ?? id
  row.querySelector('strong').textContent = label
  row.querySelector('.avatar').textContent = label[0].toUpperCase()
  f('selected').checked = options?.agents.includes(id) ?? false
  f('mode').add(new Option('跟随公共模式', ''))
  for (const option of get('mode').options) {
    f('mode').add(option.cloneNode(true))
  }
  const custom = options?.prompts_by_agent[id]
  const text = typeof custom === 'string' ? custom : custom?.system_prompt
  f('mode').value = custom?.mode ?? ''
  f('source').value = text === undefined ? 'inherit' : text ? 'own' : 'skip'
  f('text').value = text ?? ''
  const tags = options?.strip_tags_by_agent[id]
  f('customTags').checked = Array.isArray(tags)
  f('tags').value = tags?.join(', ') ?? ''
  f('customTags').onchange = () => {
    if (f('customTags').checked && !f('tags').value) {
      f('tags').value = get('tags').value
    }
    syncRow(f)
  }
  function setPromptText(value) {
    f('source').value = 'own'
    f('text').value = value
    syncRow(f)
    dirty()
  }
  f('use').onclick = () => setPromptText(get('text').value)
  f('clear').onclick = () => setPromptText('')
  row.oninput = () => syncRow(f)
  get('clientList').append(row)
  syncRow(f)
}

export function usage(value) {
  calls = value
  for (const id of Object.keys(value)) {
    create(id)
  }
  for (const [id, f] of rows) {
    const counts = calls[id]
    f('usage').textContent = counts ? `${counts.calls.toLocaleString()} 次` : ''
    f('usage').title = counts ? `处理了 ${counts.changed} 次` : ''
  }
}

export function clients(routes) {
  connected = routes.map((r) => r.agent)
  for (const id of connected) {
    create(id)
  }
}

export function fillClients(options) {
  rows.clear()
  get('clientList').replaceChildren()
  get('all').checked = !options.agents.length
  get('extra').value = ''
  for (const id of new Set([
    ...options.agents,
    ...Object.keys(options.prompts_by_agent),
    ...Object.keys(options.strip_tags_by_agent),
    ...connected,
    ...Object.keys(calls),
    'codex',
    'claude-code',
    'gemini-cli',
    'opencode'
  ])) {
    create(id, options)
  }
  usage(calls)
  syncScope()
}

function addClients() {
  const ids = list(get('extra').value.toLowerCase())
  for (const id of ids) {
    create(id)
    if (!rows.has(id)) {
      throw new Error('请输入有效的客户端英文标识。')
    }
    rows.get(id)('selected').checked = true
  }
  get('extra').value = ''
  syncScope()
  dirty()
}

get('all').onchange = syncScope
get('add').onclick = () => {
  try {
    addClients()
  } catch (error) {
    message(error.message, true)
  }
}

export function collectClients() {
  if (get('extra').value.trim()) {
    addClients()
  }
  const all = get('all').checked
  const result = { agents: [], prompts_by_agent: {}, strip_tags_by_agent: {} }
  for (const [id, f] of rows) {
    if (f('customTags').checked) {
      result.strip_tags_by_agent[id] = list(f('tags').value)
    }
    if (!all) {
      if (!f('selected').checked) {
        continue
      }
      result.agents.push(id)
    }
    const source = f('source').value
    const text = source === 'inherit' ? undefined : source === 'skip' ? '' : f('text').value
    const mode = f('mode').value
    if (mode) {
      result.prompts_by_agent[id] = { mode, ...(text !== undefined ? { system_prompt: text } : {}) }
    } else if (text !== undefined) {
      result.prompts_by_agent[id] = text
    }
  }
  if (!all && !result.agents.length) {
    throw new Error('请至少勾选一个客户端，或选择所有客户端。')
  }
  return result
}

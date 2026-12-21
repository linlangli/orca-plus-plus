import { normalize } from '../options.mjs'
import { action, ask, call, dirty, get, list, message, report } from './controls.js'
import { clients, collectClients, fillClients, syncScope, usage } from './clients.js'
import { initRoutes, renderRoutes } from './routes.js'

let saved
let revision = ''
let presets = []
let current = ''
let custom = ''
let busy = false

const hints = {
  replace: '用你的提示词覆盖现有系统指令，可能影响工具调用。首次接入建议先用追加。',
  append: '保留系统指令，将你的提示词接在后面。',
  prepend: '将你的提示词放在系统指令前面，可能影响提示缓存。',
  strip: '删除系统指令，不插入新提示词。下方文本会保留在设置里。'
}

function tab(id) {
  for (const button of document.querySelectorAll('[data-tab]')) {
    const visible = button.dataset.tab === id
    if (visible) {
      button.setAttribute('aria-current', 'page')
    } else {
      button.removeAttribute('aria-current')
    }
    get(button.dataset.tab).hidden = !visible
  }
  if (id === 'routes' || id === 'clients') {
    void refreshRelays().catch(report)
  }
  if (id !== 'routes') {
    for (const input of document.querySelectorAll('[data-field="token"]')) {
      input.value = ''
    }
    for (const show of document.querySelectorAll('[data-field="show"]')) {
      show.textContent = '显示本地密钥'
    }
  }
  get('rules').hidden = id === 'routes'
  get('controls').hidden = id === 'routes'
  get('confirm').hidden = true
  document.querySelector('main').scrollTop = 0
  message()
}

function count() {
  const length = get('text').value.length
  get('count').textContent = `${length.toLocaleString()} 字`
  get('longWarning').hidden = length <= 40000
}

function filter() {
  const q = get('filter').value.trim().toLowerCase()
  const select = get('preset')
  const groups = new Map()
  select.replaceChildren(new Option('自定义提示词', ''))
  let matches = 0
  for (const p of presets) {
    if (!`${p.name} ${p.id} ${p.group}`.toLowerCase().includes(q)) {
      continue
    }
    const group = p.group || '其他'
    if (!groups.has(group)) {
      const el = document.createElement('optgroup')
      el.label = group
      select.append(el)
      groups.set(group, el)
    }
    groups.get(group).append(new Option(p.name, p.id))
    matches++
  }
  select.value = current
  if (select.selectedIndex === -1) {
    select.selectedIndex = 0
  }
  get('matches').textContent = q ? `匹配 ${matches} 项` : `${matches} 个`
}

function matchPreset(id) {
  const prompt = get('text').value
  const match = presets.find((p) => p.id === id) ?? presets.find((p) => p.text === prompt)
  current = match?.id ?? id
  custom = current ? '' : prompt
  filter()
}

async function loadPresets() {
  for (let i = 0; i < 3; i++) {
    try {
      const response = await fetch('./presets.json', { signal: AbortSignal.timeout(5000) })
      if (response.ok) {
        presets = await response.json()
        matchPreset(current)
        return
      }
    } catch {
      // The panel remains editable if the optional library cannot be loaded.
    }
  }
  get('matches').textContent = '未加载，可手动输入'
}

function modeHint() {
  get('modeHelp').textContent = hints[get('mode').value]
  syncScope()
}

function fill(o) {
  get('enabled').checked = o.enabled
  get('mode').value = o.mode
  get('policy').value =
    o.replace_reminders === 'all' ? 'all' : o.replace_reminders ? 'behavior' : 'off'
  get('text').value = o.system_prompt
  get('debug').checked = o.debug
  get('tags').value = o.strip_tags.join(', ')
  get('filter').value = ''
  matchPreset(o.preset_id)
  count()
  fillClients(o)
  modeHint()
}

function collect() {
  const policy = get('policy').value
  return normalize({
    enabled: get('enabled').checked,
    mode: get('mode').value,
    preset_id: current,
    system_prompt: get('text').value,
    debug: get('debug').checked,
    replace_reminders: policy === 'all' ? 'all' : policy !== 'off',
    strip_tags: list(get('tags').value),
    ...collectClients()
  })
}

function savedSummary(o) {
  const clip = (text) => (text.length > 60 ? `${text.slice(0, 60)}…（共 ${text.length} 字）` : text)
  return JSON.stringify(o, (key, v) => (typeof v === 'string' ? clip(v) : v), 2)
}

async function read() {
  let text = ''
  let part
  do {
    part = await call('options.read', { offset: text.length, revision: part?.revision ?? '' })
    text += part.text
  } while (!part.done)
  saved = JSON.parse(text)
  revision = part.revision
  fill(saved)
  get('saved').textContent = savedSummary(saved)
  get('dirty').textContent = '已同步'
  delete get('dirty').dataset.pending
}

async function save() {
  const data = JSON.stringify(collect())
  let result
  // The frame accepts 64 KiB per call, including the JSON envelope.
  for (let offset = 0; offset < data.length;) {
    let text = data.slice(offset, offset + 48000)
    while (new TextEncoder().encode(JSON.stringify(text)).length > 60000) {
      text = text.slice(0, Math.floor(text.length / 2))
    }
    result = await call('options.write', {
      text,
      offset,
      revision,
      done: offset + text.length === data.length
    })
    offset += text.length
  }
  if (!result?.saved) {
    throw new Error('配置未写入，请重新保存。')
  }
  revision = result.revision
  await read()
  message(result.error || '设置已保存。', Boolean(result.error))
}

async function locked(fn) {
  if (busy) {
    return
  }
  busy = true
  get('rules').inert = true
  get('controls').inert = true
  try {
    await fn()
  } finally {
    get('rules').inert = false
    get('controls').inert = false
    busy = false
  }
}

function importedOptions(json) {
  const candidates = []
  function visit(item, depth) {
    if (!item || typeof item !== 'object' || depth > 6) {
      return
    }
    if (
      Object.hasOwn(item, 'system_prompt') ||
      Object.hasOwn(item, 'prompts_by_agent') ||
      (item.mode === 'strip' && Object.hasOwn(item, 'enabled'))
    ) {
      candidates.push(item)
      return
    }
    for (const child of Object.values(item)) {
      visit(child, depth + 1)
    }
  }
  visit(json, 0)
  if (candidates.length !== 1) {
    throw new Error('无法确定提示词配置，请单独导入原插件的 options 对象。')
  }
  return normalize(candidates[0])
}

function connect(info) {
  renderRoutes(info)
  clients(info.routes)
}

async function refreshRelays() {
  const info = await call('gateway.get')
  connect(info)
  usage(info.usage)
}

async function start() {
  const info = await call('gateway.get')
  initRoutes()
  connect(info)
  usage(info.usage)
  await read()
  get('startup').hidden = true
  tab('prompt')
  void loadPresets()
  window.orca.plugin.on('usage.changed', usage)
  window.orca.plugin.on('gateway.changed', connect)
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.onclick = () => tab(button.dataset.tab)
  }
  get('connection').onclick = get('setup').onclick = () => tab('routes')
  action(get('refreshRelays'), refreshRelays)
  get('goPrompt').onclick = () => tab('prompt')
  window.addEventListener('focus', () => {
    if (!get('routes').hidden && !get('manual').open) {
      void refreshRelays().catch(report)
    }
  })
  get('rules').oninput = (event) => {
    if (event.target !== get('filter') && event.target !== get('file')) {
      dirty()
    }
  }
  get('filter').oninput = filter
  get('preset').onchange = () => {
    if (!current) {
      custom = get('text').value
    }
    current = get('preset').value
    get('text').value = presets.find((p) => p.id === current)?.text ?? custom
    count()
    dirty()
  }
  get('text').oninput = () => {
    current = ''
    get('preset').value = ''
    custom = get('text').value
    count()
  }
  get('mode').onchange = modeHint
  get('emptyTags').onclick = () => {
    get('tags').value = ''
    dirty()
  }
  get('restoreTags').onclick = () => {
    get('tags').value = info.defaults.join(', ')
    dirty()
  }
  action(get('save'), () => locked(save))
  action(get('reload'), () => {
    if (get('dirty').dataset.pending) {
      return ask('重新读取将放弃未保存的修改。', '重新读取', () => locked(read))
    }
    return locked(read)
  })
  get('import').onclick = () => get('file').click()
  get('file').onchange = async () => {
    const file = get('file').files[0]
    get('file').value = ''
    if (!file) {
      return
    }
    try {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('配置文件过大，请单独导入插件的 options 对象。')
      }
      const options = importedOptions(JSON.parse(await file.text()))
      const apply = () => {
        fill(options)
        dirty()
        tab('prompt')
        message('配置已载入，检查后点击保存设置。')
      }
      if (get('dirty').dataset.pending) {
        ask('导入会替换当前未保存的修改。', '载入', apply)
      } else {
        apply()
      }
    } catch (error) {
      report(error instanceof SyntaxError ? new Error('请选择有效的 JSON 文件。') : error)
    }
  }
  if (!window.orca.files?.saveAs) {
    get('export').hidden = true
  } else {
    action(get('export'), () =>
      window.orca.files.saveAs({
        suggestedName: 'prompt-override.json',
        mimeType: 'application/json',
        data: JSON.stringify(saved, null, 2)
      })
    )
  }
}

start().catch((error) => {
  get('startup').textContent = '无法读取配置，请检查插件权限和后台状态后重新打开面板。'
  report(error)
})

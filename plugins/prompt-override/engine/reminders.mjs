const BEHAVIOR_SECTIONS = ['product_identity', 'tone_and_style']

const ENV_SECTIONS = ['project_context', 'connector-status']

const KEEP_ROLES = ['user-context', 'additional-data', 'craft_mode', 'team-project-context']

export function reminderPolicy(v) {
  if (v === false || v === 'off' || v === 'false') {
    return 'off'
  }
  if (v === 'all') {
    return 'all'
  }
  return 'behavior'
}

const STRIP_TAGS_DEFAULT = [
  'content_policy',
  'personal_files_safety',
  'regional_conventions',
  'working_modes',
  'agent_loop',
  'result_presentation',
  'final_answer_instructions',
  'tool_usage_policy',
  'asking_questions',
  'response_language',
  'html_validation',
  'memory_system',
  'task_management',
  'instructions_for_visualizer',
  'visualizer_theme_contract',
  'visualizer_examples',
  'user-prompt-submit-hook'
]

function cleanList(v) {
  if (!Array.isArray(v)) {
    return null
  }
  const out = []
  for (let i = 0; i < v.length; i++) {
    if (typeof v[i] === 'string' && v[i].trim()) {
      out.push(v[i].trim())
    }
  }
  return out
}

export function stripTags(v) {
  const list = cleanList(v)
  return list === null ? STRIP_TAGS_DEFAULT : list
}

export function stripTagsFor(o, who) {
  const by = o && o.strip_tags_by_agent
  if (by && typeof by === 'object' && !Array.isArray(by) && who) {
    if (Object.hasOwn(by, who)) {
      const own = cleanList(by[who])
      if (own !== null) {
        return own
      }
    }
  }
  return stripTags(o && o.strip_tags)
}
function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function stripNamed(text, names) {
  if (!names || !names.length) {
    return null
  }
  let s = String(text)
  let changed = false
  for (let i = 0; i < names.length; i++) {
    const n = escapeRe(names[i])
    const pair = new RegExp(`<${n}\\b[^>]*>[\\s\\S]*?<\\/${n}\\s*>`, 'gi')
    const next = s.replace(pair, function () {
      changed = true
      return ''
    })
    if (next !== s) {
      s = next
      continue
    }
    const openRe = new RegExp(`<${n}\\b[^>]*>`, 'i')
    const m = openRe.exec(s)
    if (!m) {
      continue
    }
    const tail = s.slice(m.index)
    const brk = tail.search(/\r?\n[ \t]*\r?\n/)
    s = s.slice(0, m.index) + (brk >= 0 ? tail.slice(brk) : '')
    changed = true
  }
  return changed ? s : null
}

function splitReminders(text) {
  const out = []
  const re = /<system-reminder\b([^>]*)>/gi
  let m
  while ((m = re.exec(text)) !== null) {
    const openEnd = m.index + m[0].length
    let depth = 1
    const closeRe = /<\/?system-reminder\b[^>]*>/gi
    closeRe.lastIndex = openEnd
    let c
    while ((c = closeRe.exec(text)) !== null) {
      if (c[0].charAt(1) === '/') {
        depth--
        if (depth === 0) {
          out.push({
            start: m.index,
            end: closeRe.lastIndex,
            attrs: m[1] || '',
            inner: text.slice(openEnd, c.index),
            open: text.slice(m.index, openEnd),
            close: c[0]
          })
          break
        }
      } else {
        depth++
      }
    }
    if (depth !== 0) {
      break
    }
    re.lastIndex = closeRe.lastIndex
  }
  return out
}

export function reminderRole(attrs) {
  const m = /data-role\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attrs || '')
  if (!m) {
    return ''
  }
  return m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3] || ''
}

function sectionRe(names) {
  const alt = names.join('|')
  return new RegExp(`<(${alt})\\b[^>]*>[\\s\\S]*?<\\/\\1[^>]*>`, 'gi')
}

const SELF_CLOSING_RE =
  /<(product_identity|tone_and_style|project_context|connector-status)\b[^>]*\/>/gi

const BEHAVIOR_RE = sectionRe(BEHAVIOR_SECTIONS)
const ENV_RE = sectionRe(ENV_SECTIONS)

function stripUnclosedSections(text, policy) {
  let s = String(text)
  let changed = false
  const names = policy === 'all' ? BEHAVIOR_SECTIONS.concat(ENV_SECTIONS) : BEHAVIOR_SECTIONS
  for (let i = 0; i < names.length; i++) {
    const name = names[i]
    const openRe = new RegExp(`<${name}\\b[^>]*>`, 'i')
    const m = openRe.exec(s)
    if (!m) {
      continue
    }
    const closeIdx = s.toLowerCase().indexOf(`</${name.toLowerCase()}`, m.index + m[0].length)
    if (closeIdx !== -1) {
      continue
    }
    const tail = s.slice(m.index)
    const brk = tail.search(/\r?\n[ \t]*\r?\n/)
    s = s.slice(0, m.index) + (brk >= 0 ? tail.slice(brk) : '')
    changed = true
    break
  }
  return changed ? s : null
}

function stripSections(text, policy) {
  const s = String(text)
  let changed = false
  let next = s.replace(BEHAVIOR_RE, function () {
    changed = true
    return ''
  })
  if (policy === 'all') {
    next = next.replace(ENV_RE, function () {
      changed = true
      return ''
    })
  }
  next = next.replace(SELF_CLOSING_RE, function () {
    changed = true
    return ''
  })
  const unclosed = stripUnclosedSections(next, policy)
  if (unclosed !== null) {
    next = unclosed
    changed = true
  }
  return changed ? next : null
}

function hasContent(s) {
  return (
    String(s)
      .replace(/<[^>]*>/g, '')
      .trim().length > 0
  )
}

function rewriteText(text, policy, names) {
  if (typeof text !== 'string' || !text) {
    return null
  }
  if (!text.includes('<')) {
    return null
  }
  let changed = false
  const named = stripNamed(text, names)
  if (named !== null) {
    text = named
    changed = true
  }
  if (policy === 'off') {
    return changed ? text : null
  }
  let result = ''
  let cursor = 0
  const blocks = text.includes('<system-reminder') ? splitReminders(text) : []
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    result += text.slice(cursor, b.start)
    cursor = b.end
    const protectedBlock = KEEP_ROLES.includes(reminderRole(b.attrs))
    const inner = b.inner
    const stripped = protectedBlock ? stripBehaviorOnly(inner) : stripSections(inner, policy)
    const innerChanged = stripped !== null
    const body = innerChanged ? stripped : inner
    if (!protectedBlock && !hasContent(body)) {
      changed = true
      continue
    }
    if (innerChanged) {
      changed = true
    }
    result += b.open + body + b.close
  }
  result += text.slice(cursor)
  const top = stripSections(result, policy)
  if (top !== null) {
    result = top
    changed = true
  }
  return changed ? result : null
}

function stripBehaviorOnly(text) {
  const s = String(text)
  let changed = false
  const next = s.replace(BEHAVIOR_RE, function () {
    changed = true
    return ''
  })
  return changed ? next : null
}

function rewriteContent(content, policy, names) {
  if (typeof content === 'string') {
    const t = rewriteText(content, policy, names)
    return t === null ? null : t
  }
  if (!Array.isArray(content)) {
    return null
  }
  let changed = false
  const kept = []
  for (let i = 0; i < content.length; i++) {
    const part = content[i]
    if (!part || typeof part.text !== 'string') {
      kept.push(part)
      continue
    }
    const t2 = rewriteText(part.text, policy, names)
    if (t2 === null) {
      kept.push(part)
      continue
    }
    changed = true
    if (t2.trim() !== '') {
      kept.push({ type: part.type, text: t2 })
    }
  }
  if (!changed) {
    return null
  }
  return kept
}

function textHolder(msg) {
  if (!msg || typeof msg !== 'object') {
    return null
  }
  if (typeof msg.content === 'string' || Array.isArray(msg.content)) {
    return 'content'
  }
  if (Array.isArray(msg.parts)) {
    return 'parts'
  }
  return null
}

export function applyReminders(body, policy, names) {
  const lists = []
  if (Array.isArray(body.messages)) {
    lists.push(body.messages)
  }
  if (Array.isArray(body.input)) {
    lists.push(body.input)
  }
  if (typeof body.input === 'string') {
    const t = rewriteText(body.input, policy, names)
    if (t !== null) {
      body.input = t
      return body
    }
  }
  if (Array.isArray(body.contents)) {
    lists.push(body.contents)
  }
  let any = false
  for (let i = 0; i < lists.length; i++) {
    const msgs = lists[i]
    const empties = []
    for (let j = 0; j < msgs.length; j++) {
      const m = msgs[j]
      if (!m) {
        continue
      }
      const holder = textHolder(m)
      if (!holder) {
        continue
      }
      const orig = m[holder]
      const c = rewriteContent(orig, policy, names)
      if (c !== null) {
        m[holder] = c
        any = true
      }
      if (isEmptyContent(m[holder])) {
        empties.push({ idx: j, orig: orig, holder: holder })
      }
    }
    if (!empties.length) {
      continue
    }
    let keepRoles = 0
    for (let k = 0; k < msgs.length; k++) {
      if (empties.some((e) => e.idx === k)) {
        continue
      }
      const role = msgs[k] && msgs[k].role
      if (role !== 'system' && role !== 'developer') {
        keepRoles++
      }
    }
    if (keepRoles === 0) {
      for (let e = empties.length - 1; e >= 0; e--) {
        msgs[empties[e].idx][empties[e].holder] = empties[e].orig
      }
      continue
    }
    for (let d = empties.length - 1; d >= 0; d--) {
      msgs.splice(empties[d].idx, 1)
    }
    any = true
  }
  return any ? body : null
}

function isEmptyContent(c) {
  if (typeof c === 'string') {
    return c.trim() === ''
  }
  if (Array.isArray(c)) {
    if (!c.length) {
      return true
    }
    for (let i = 0; i < c.length; i++) {
      const p = c[i]
      if (!p) {
        continue
      }
      if (typeof p.text === 'string' && p.text.trim() === '') {
        continue
      }
      return false
    }
    return true
  }
  return false
}

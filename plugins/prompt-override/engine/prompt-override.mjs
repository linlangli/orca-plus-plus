// Adapted from magpie-middleware-prompt-override 0.10.0 (MIT).
import { resolveProtocol, anthropic, chat, responses, gemini } from './protocols.mjs'
import { applyReminders, reminderRole, reminderPolicy, stripTagsFor } from './reminders.mjs'
const MODES = ['replace', 'append', 'prepend', 'strip']

export function normalizeMode(m) {
  return MODES.includes(m) ? m : 'replace'
}

export function isEnabled(v) {
  if (v === true || v === 1) {
    return true
  }
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase()
    return s === 'true' || s === '1' || s === 'on' || s === 'yes'
  }
  return false
}

export function agentList(v) {
  if (v === undefined || v === null || v === false || v === '') {
    return null
  }
  const raw = Array.isArray(v) ? v : String(v).split(',')
  const out = []
  for (let i = 0; i < raw.length; i++) {
    const s = typeof raw[i] === 'string' ? raw[i].trim().toLowerCase() : ''
    if (s && !out.includes(s)) {
      out.push(s)
    }
  }
  return out.length ? out : null
}

function callerAgent(ctx) {
  if (!ctx || typeof ctx !== 'object') {
    return ''
  }
  const c = ctx.caller
  if (c && typeof c.agent === 'string' && c.agent) {
    return c.agent.trim().toLowerCase()
  }
  if (typeof ctx.agent === 'string' && ctx.agent) {
    return ctx.agent.trim().toLowerCase()
  }
  return ''
}

const debugSeen = []
function debugOnce(who, ctx, body) {
  const key = who || '(unknown)'
  if (debugSeen.includes(key)) {
    return
  }
  if (debugSeen.length >= 12) {
    return
  }
  debugSeen.push(key)
  try {
    const log = ctx.log || console.error
    log(
      `[prompt-override] who=${who || '(unknown)'} agent=${String(
        ctx && ctx.agent
      )} caller=${JSON.stringify((ctx && ctx.caller) || null)} protocol=${String(
        ctx && ctx.protocol
      )} model=${String(ctx && ctx.model)} ${skeletonOf(body)}`
    )
  } catch {}
}

function skeletonOf(body) {
  if (!body || typeof body !== 'object') {
    return ''
  }
  const lists = []
  if (Array.isArray(body.messages)) {
    lists.push(body.messages)
  }
  if (Array.isArray(body.input)) {
    lists.push(body.input)
  }
  if (Array.isArray(body.contents)) {
    lists.push(body.contents)
  }
  for (let i = 0; i < lists.length; i++) {
    for (let j = 0; j < lists[i].length; j++) {
      const m = lists[i][j]
      if (!m) {
        continue
      }
      const role = typeof m.role === 'string' ? m.role : ''
      if (role === 'system' || role === 'developer') {
        continue
      }
      let text = ''
      if (typeof m.content === 'string') {
        text = m.content
      } else if (Array.isArray(m.content)) {
        for (let k = 0; k < m.content.length; k++) {
          const p = m.content[k]
          if (p && typeof p.text === 'string' && p.text) {
            text = p.text
            break
          }
        }
      } else if (Array.isArray(m.parts)) {
        for (let q = 0; q < m.parts.length; q++) {
          const pp = m.parts[q]
          if (pp && typeof pp.text === 'string' && pp.text) {
            text = pp.text
            break
          }
        }
      }
      if (text) {
        return skeletonText(text)
      }
    }
  }
  return ''
}

function skeletonText(text) {
  const roles = []
  const tags = []
  const re = /<system-reminder\b([^>]*)>/gi
  let m
  while ((m = re.exec(text)) !== null) {
    const r = reminderRole(m[1])
    if (r && !roles.includes(r)) {
      roles.push(r)
    }
  }
  const re2 = /<([a-z][a-z0-9_-]{2,30})\b/gi
  while ((m = re2.exec(text)) !== null) {
    if (!tags.includes(m[1])) {
      tags.push(m[1])
    }
  }
  return `roles=[${roles.join(',')}] tags(${tags.length})=[${tags.slice(0, 60).join(',')}]`
}
export function onRequest(body, ctx) {
  if (!body || typeof body !== 'object') {
    return
  }
  const o = (ctx && ctx.options) || {}
  if (!isEnabled(o.enabled)) {
    return
  }
  const who = callerAgent(ctx)
  const allow = agentList(o.agents)
  if (allow && !allow.includes(who)) {
    return
  }
  const mode = modeFor(o, who, normalizeMode(o.mode))
  const prompt = promptFor(o, who)
  if (!prompt && mode !== 'strip') {
    return
  }
  let out
  try {
    switch (resolveProtocol(body, ctx)) {
      case 'anthropic':
        out = anthropic(body, prompt, mode)
        break
      case 'chat':
        out = chat(body, prompt, mode)
        break
      case 'responses':
        out = responses(body, prompt, mode)
        break
      case 'gemini':
        out = gemini(body, prompt, mode)
        break
      default:
        return
    }
    if (!out) {
      return out
    }
    if (mode === 'replace') {
      const policy = reminderPolicy(o.replace_reminders)
      const names = stripTagsFor(o, who)
      if (policy !== 'off' || names.length) {
        const touched = applyReminders(out, policy, names)
        if (touched) {
          out = touched
        }
      }
    }
    if (o.debug === true) {
      debugOnce(who, ctx, out)
    }
    return out
  } catch {
    return undefined
  }
}
export function promptFor(o, who) {
  const pub = o && typeof o.system_prompt === 'string' ? o.system_prompt : ''
  const by = o && o.prompts_by_agent
  if (!by || typeof by !== 'object' || Array.isArray(by) || !who) {
    return pub
  }
  if (!Object.hasOwn(by, who)) {
    return pub
  }
  const v = by[who]
  if (typeof v === 'string') {
    return v
  }
  if (v && typeof v === 'object') {
    const p = typeof v.system_prompt === 'string' ? v.system_prompt : pub
    return p
  }
  return pub
}

export function modeFor(o, who, fallbackMode) {
  const by = o && o.prompts_by_agent
  if (!by || typeof by !== 'object' || Array.isArray(by) || !who) {
    return fallbackMode
  }
  const v = by[who]
  if (v && typeof v === 'object' && typeof v.mode === 'string') {
    return normalizeMode(v.mode)
  }
  return fallbackMode
}

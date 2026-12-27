// Adapted from Orca's agent-session-handoff-context for Nexus journal entries.
import { sliceAtCodeUnitLimit } from '../../text/surrogate-safe-text-slice'

const MAX_TOOL_CHARS = 8_000
const MAX_MESSAGE_CHARS = 8_000
const MAX_CONTEXT_CHARS = 36_000
const MIN_ENTRY_CHARS = 256
const SHORTENING_MARKER = '\n[…中间内容已省略…]\n'
export type ContextEntry = {
  role: 'user' | 'assistant'
  text: string
  steer?: boolean
  evidence?: 'task' | 'change' | 'tool'
}

export function buildAgentSessionHandoffContext(entries: ContextEntry[], truncated: boolean) {
  const first = entries.find((e) => e.role === 'user')
  const latestUser = entries.findLast((e) => e.role === 'user' && !e.steer)
  const latestSteer = entries.findLast((e) => e.steer)
  const latestAssistant = entries.findLast((e) => e.role === 'assistant' && !e.evidence)
  const decision = entries.findLast(
    (e) =>
      e.role === 'user' &&
      /决定|约束|必须|不要|改为|采用|\b(?:decision|must|requirement)\b/i.test(e.text)
  )
  const priority = new Set([first, latestUser, latestSteer, latestAssistant, decision])
  const picked = new Map<ContextEntry, string>()
  const newest = entries.toReversed()
  const take = (candidates: ContextEntry[], budget: number, limit: number) => {
    for (const entry of candidates) {
      if (budget < MIN_ENTRY_CHARS) {
        truncated = true
        break
      }
      const text = excerpt(entry.text, Math.min(limit, budget - 64))
      truncated ||= text !== entry.text
      picked.set(entry, text)
      budget -= text.length + 64
    }
    return budget
  }
  const evidence = newest.filter((e) => e.evidence)
  const important = new Set([
    evidence.find((e) => e.evidence === 'task'),
    evidence.find((e) => e.evidence === 'change')
  ])
  const unused = take(
    [...evidence.filter((e) => important.has(e)), ...evidence.filter((e) => !important.has(e))],
    MAX_TOOL_CHARS,
    2_000
  )
  const messages = newest.filter((e) => !e.evidence)
  take(
    [...messages.filter((e) => priority.has(e)), ...messages.filter((e) => !priority.has(e))],
    MAX_CONTEXT_CHARS - MAX_TOOL_CHARS + unused,
    Math.min(
      MAX_MESSAGE_CHARS,
      Math.floor((MAX_CONTEXT_CHARS - MAX_TOOL_CHARS) / priority.size) - 64
    )
  )
  const selected = entries.flatMap((e) => {
    const text = picked.get(e)
    return text ? [{ role: e.role, text }] : []
  })
  if (truncated && selected.length) {
    selected[0].text = `[部分历史或工具细节已省略]\n${selected[0].text}`
  }
  return selected
}

function excerpt(value: string, maxChars: number): string {
  if (value.length <= maxChars) {
    return value
  }
  if (maxChars < SHORTENING_MARKER.length) {
    return sliceAtCodeUnitLimit(value, maxChars)
  }
  const { headEnd, tailStart } = excerptBounds(value, maxChars)
  return value.slice(0, headEnd) + SHORTENING_MARKER + value.slice(tailStart)
}

function excerptBounds(value: string, maxChars: number): { headEnd: number; tailStart: number } {
  const available = Math.max(0, maxChars - SHORTENING_MARKER.length)
  const headEnd = sliceAtCodeUnitLimit(value, Math.ceil(available / 2)).length
  let tailStart = value.length - Math.floor(available / 2)
  const code = value.charCodeAt(tailStart)
  if (code >= 0xdc00 && code <= 0xdfff) {
    tailStart++
  }
  return { headEnd, tailStart }
}

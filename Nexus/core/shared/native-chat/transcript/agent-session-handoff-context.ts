// Adapted from Orca's agent-session-handoff-context for Nexus journal entries.
import { sliceAtCodeUnitLimit } from '../../text/surrogate-safe-text-slice'
import { estimateTokens } from '../../text/token-estimate'

const MAX_HISTORY_TOKENS = 8192
const PROMPT_OVERHEAD = 128
const MAX_MESSAGE_CHARS = 8_000
const MAX_CONTEXT_CHARS = 36_000
const MIN_ENTRY_TOKENS = 42
const SHORTENING_MARKER = '\n[…中间内容已省略…]\n'
export type ContextEntry = {
  role: 'user' | 'assistant'
  text: string
  steer?: boolean
  evidence?: 'task' | 'change' | 'tool'
}

export function tokens(text: string) {
  return estimateTokens([text]) ?? new TextEncoder().encode(text).length
}

export function historyBudget(prompt: string, windowTokens?: number, usedTokens = 0) {
  // Reserve the current request and room for the next generation. No report means a conservative default.
  const remaining = windowTokens ? windowTokens - usedTokens : 24576
  const room = remaining - 2048 - tokens(prompt)
  return Math.max(windowTokens ? 0 : 1024, Math.min(MAX_HISTORY_TOKENS, Math.floor(room / 2)))
}

export function isDecision(text: string) {
  return /决定|约束|必须|不要|改为|采用|\b(?:decision|must|requirement)\b/i.test(text)
}

function fit(entry: ContextEntry, chars: number, allowance: number) {
  let limit = Math.min(chars, entry.text.length)
  while (limit > 0 && allowance >= MIN_ENTRY_TOKENS) {
    const text = excerpt(entry.text, limit, entry.role === 'user')
    const cost = tokens(JSON.stringify({ role: entry.role, text })) + 4
    if (cost <= allowance) {
      return { text, cost }
    }
    limit = Math.floor(limit * Math.min(0.85, allowance / cost))
  }
}

export function buildAgentSessionHandoffContext(
  entries: ContextEntry[],
  truncated: boolean,
  budget = MAX_HISTORY_TOKENS
) {
  const newest = entries.toReversed()
  const anchors = new Set(
    [
      entries.find((e) => e.role === 'user'),
      newest.find((e) => e.role === 'user' && !e.steer),
      newest.find((e) => e.steer),
      newest.find((e) => e.role === 'user' && isDecision(e.text)),
      newest.find((e) => e.role === 'assistant' && !e.evidence),
      newest.find((e) => e.evidence === 'task'),
      newest.find((e) => e.evidence === 'change'),
      newest.find((e) => e.evidence === 'tool')
    ].filter((e) => e !== undefined)
  )
  const picked = new Map<ContextEntry, string>()
  let remaining = Math.min(MAX_HISTORY_TOKENS, budget) - PROMPT_OVERHEAD
  let chars = MAX_CONTEXT_CHARS - 64
  let tools = Math.floor(remaining / 4)
  function take(entry: ContextEntry, share: number, limit: number) {
    const allowance = Math.min(share, entry.evidence ? tools : remaining)
    const part = fit(entry, Math.min(chars, limit), allowance)
    if (!part) {
      truncated = true
      return
    }
    picked.set(entry, part.text)
    truncated ||= part.text !== entry.text
    remaining -= part.cost
    chars -= part.text.length + 1
    if (entry.evidence) {
      tools -= part.cost
    }
  }
  let pending = anchors.size
  let evidenceCount = [...anchors].filter((e) => e.evidence).length
  // Allocate the short records first so their unused share returns to the longer ones.
  for (const entry of [...anchors].sort((a, b) => a.text.length - b.text.length)) {
    const share = Math.floor(remaining / pending--)
    const allowance = entry.evidence ? Math.min(share, Math.floor(tools / evidenceCount--)) : share
    take(
      entry,
      allowance,
      Math.min(entry.evidence ? 2000 : MAX_MESSAGE_CHARS, Math.floor(chars / (pending + 1)))
    )
  }
  let recent = 0
  for (const entry of newest) {
    if (anchors.has(entry)) {
      continue
    }
    if (remaining < MIN_ENTRY_TOKENS || chars < 64) {
      truncated = true
      break
    }
    const limit = entry.evidence ? 480 : recent++ < 4 ? 2400 : 480
    take(entry, Math.min(remaining, 1024), limit)
  }
  const selected = entries.flatMap((e) => {
    const text = picked.get(e)
    return text ? [{ role: e.role, text }] : []
  })
  if (truncated && selected.length) {
    selected[0].text = `[部分历史或工具细节已省略]\n${selected[0].text}`
  }
  return selected
}

function excerpt(value: string, maxChars: number, user: boolean): string {
  if (value.length <= maxChars) {
    return value
  }
  if (maxChars < SHORTENING_MARKER.length) {
    return sliceAtCodeUnitLimit(value, maxChars)
  }
  if (user && maxChars >= 180) {
    const line = value.split('\n').findLast(isDecision)
    if (line) {
      const middle = sliceAtCodeUnitLimit(line, Math.floor(maxChars / 3))
      const bounds = excerptBounds(value, maxChars - middle.length - SHORTENING_MARKER.length)
      const at = value.lastIndexOf(line)
      if (at >= bounds.headEnd && at + middle.length <= bounds.tailStart) {
        return [value.slice(0, bounds.headEnd), middle, value.slice(bounds.tailStart)].join(
          SHORTENING_MARKER
        )
      }
    }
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

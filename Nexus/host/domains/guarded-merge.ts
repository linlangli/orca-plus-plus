import { diffArrays } from 'diff'
import { maxFileBytes } from '../../protocol/files'
import { exceedsLineLimit } from './guarded-file'

type Change = { start: number; end: number; replacement: string[] }

function lines(text: string) {
  const rows = text.split('\n')
  const tail = rows.pop()
  const complete = rows.map((row) => `${row}\n`)
  if (tail) {
    complete.push(tail)
  }
  return complete
}

function changes(from: string[], to: string[]): Change[] | null {
  const chunks = diffArrays(from, to, { timeout: 60, maxEditLength: 1200 })
  if (!chunks) {
    return null
  }
  const before = new Set(from)
  const after = new Set(to)
  let position = 0
  const result: Change[] = []
  let pending: Change | undefined
  for (const chunk of chunks) {
    if (!chunk.added && !chunk.removed) {
      position += chunk.count
      pending = undefined
      continue
    }
    // A moved or repeated line can admit another alignment. Never guess which copy changed.
    const opposite = chunk.added ? before : after
    if (chunk.value.some((line) => opposite.has(line))) {
      return null
    }
    if (!pending) {
      pending = { start: position, end: position, replacement: [] }
      result.push(pending)
    }
    if (chunk.added) {
      pending.replacement.push(...chunk.value)
    } else {
      position += chunk.count
      pending.end = position
    }
  }
  return result
}

export function reconcileText(base: string, desired: string, current: string): string | null {
  if (
    [base, desired, current].some(
      (text) => Buffer.byteLength(text) > maxFileBytes || exceedsLineLimit(text)
    )
  ) {
    return null
  }
  if (base === current) {
    return desired
  }
  if (base === desired || desired === current) {
    return current
  }
  const source = lines(base)
  const incoming = changes(source, lines(desired))
  const local = changes(source, lines(current))
  if (!incoming || !local) {
    return null
  }
  const ordered = [...incoming, ...local].sort((a, b) => a.start - b.start || a.end - b.end)
  const result: string[] = []
  let cursor = 0
  let insertion: number | undefined
  for (const { start, end, replacement } of ordered) {
    if (start < cursor || (start === end && start === insertion)) {
      return null
    }
    insertion = start === end ? start : undefined
    result.push(...source.slice(cursor, start), ...replacement)
    cursor = end
  }
  result.push(...source.slice(cursor))
  if (result.some((line, i) => i + 1 < result.length && !line.endsWith('\n'))) {
    return null
  }
  const merged = result.join('')
  return Buffer.byteLength(merged) > maxFileBytes || exceedsLineLimit(merged) ? null : merged
}

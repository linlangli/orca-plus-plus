import { isRecord } from '../../../shared/validation/record'
export function readRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {}
}

export function readString(source: Record<string, unknown>, key: string): string | null {
  const value = source[key]
  return typeof value === 'string' && value.length > 0 ? value : null
}

export function readTextContent(source: Record<string, unknown>, key: string): string | null {
  const direct = readString(source, key)
  if (direct) {
    return direct
  }
  const value = source[key]
  if (!Array.isArray(value)) {
    return null
  }
  const parts = value.flatMap((part) => {
    if (typeof part === 'string') {
      return part.length > 0 ? [part] : []
    }
    if (typeof part !== 'object' || part === null) {
      return []
    }
    const text = readString(readRecord(part), 'text')
    return text ? [text] : []
  })
  return parts.length > 0 ? parts.join('\n') : null
}

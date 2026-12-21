export type CodexRelay = { id: string; name: string; baseUrl: string; chatCompletions?: boolean }

export type CodexRelayAction =
  | { type: 'list' }
  | ({ type: 'save'; id?: string; apiKey?: string } & Omit<CodexRelay, 'id'>)
  | { type: 'remove'; id: string }

export function isCodexRelayId(id: unknown): boolean {
  return typeof id === 'string' && /^relay-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
}

export function codexRelayBaseUrl(value: string): string | null {
  try {
    const url = new URL(value.trim())
    const local = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    if (
      (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.username ||
      url.password ||
      url.href.includes('?') ||
      url.href.includes('#')
    ) {
      return null
    }
    return url.href.replace(/\/+$/, '')
  } catch {
    return null
  }
}

export type RelayProbe = {
  status:
    | 'ready'
    | 'empty'
    | 'auth'
    | 'rateLimit'
    | 'timeout'
    | 'network'
    | 'invalid'
    | 'http'
    | 'secret'
  models: string[]
  httpStatus?: number
  checkedAt: number
}

export type RelaysApi = {
  manage: (action: CodexRelayAction) => Promise<CodexRelay[]>
  probe: (id: string, refresh?: boolean) => Promise<RelayProbe>
}

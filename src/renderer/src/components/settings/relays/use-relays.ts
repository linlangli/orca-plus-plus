import { useEffect, useState } from 'react'
import type { CodexRelay } from '../../../../../shared/agent-accounts/codex/codex-relay'

export const relaysChanged = 'orca:codex-relays-changed'

export function useRelays() {
  const [relays, setRelays] = useState<CodexRelay[]>([])
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const api = window.api?.relays?.manage
    if (!api) {
      return
    }
    const pending = { version: 0 }
    const refresh = async () => {
      const request = ++pending.version
      try {
        const rows = await api({ type: 'list' })
        if (request === pending.version) {
          setLoaded(true)
          setRelays(rows)
          setFailed(false)
        }
      } catch {
        if (request === pending.version) {
          setFailed(true)
          setRelays([])
        }
      }
    }
    void refresh()
    window.addEventListener(relaysChanged, refresh)
    window.addEventListener('focus', refresh)
    return () => {
      pending.version++
      window.removeEventListener(relaysChanged, refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return { relays, failed, loaded }
}

import { useEffect, useState } from 'react'
import { inheritedMessages } from '../../protocol/merge-history'
import type { Session } from '../../protocol'
import { explain } from './session-state'
export type BranchEntries = Map<string, ReturnType<typeof inheritedMessages>>
export function useMergeBranches(sessions: Session[]) {
  const [entries, set] = useState<BranchEntries>(new Map())
  const [error, fail] = useState('')
  useEffect(() => {
    let live = true
    async function load() {
      const map: BranchEntries = new Map()
      for (const s of sessions) {
        if (!live) {
          return
        }
        if (s.hasCarry) {
          const inherited = inheritedMessages(await window.nexus.branchHistory(s.id))
          if (!inherited.length) {
            throw new Error('无法读取分支历史')
          }
          map.set(s.id, inherited)
        }
      }
      if (live) {
        set(map)
      }
    }
    if (sessions.some((s) => s.hasCarry)) {
      void load().catch((e) => {
        if (live) {
          fail(explain(e))
        }
      })
    }
    return () => {
      live = false
    }
  }, [sessions])
  return { entries, error }
}

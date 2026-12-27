import { useState } from 'react'
import type { useAccountData } from './account-data'
import { explain } from './session-state'
export function useOrcaImport(
  data: ReturnType<typeof useAccountData>,
  setError: (message: string) => void,
  closeForm: () => void
) {
  const [importing, setImporting] = useState(false)
  const [pendingRelays, setPendingRelays] = useState<{ name: string; endpoint: string }[]>([])
  const [summary, setSummary] = useState('')
  async function importAccounts(renew?: string) {
    setImporting(true)
    setPendingRelays([])
    setSummary('')
    setError('')
    try {
      const {
        imported,
        duplicates,
        skipped,
        selected,
        updated,
        relays,
        pendingRelays: pending = []
      } = await window.nexus.importOrca(renew)
      setPendingRelays(pending)
      setSummary(
        `${[
          relays ? `已导入 ${relays} 个中转站` : '',
          pending.length ? '部分中转站需补填密钥或模型' : '',
          selected ? '已将首个导入账户设为新会话默认账户' : '',
          updated ? '已从 Orca 更新登录' : '',
          imported ? `已导入 ${imported} 个 Codex 账户` : '',
          duplicates ? `${duplicates} 个账户已存在` : '',
          skipped ? `${skipped} 个账户无法导入，请检查 Orca 和系统 Codex 的登录状态` : ''
        ]
          .filter(Boolean)
          .join('，')}。`
      )
      if (imported || updated || relays) {
        if (updated) {
          closeForm()
        }
        await data.manage({ kind: 'list' })
      }
    } catch (reason) {
      setError(explain(reason))
    } finally {
      setImporting(false)
    }
  }
  return { importing, summary, pendingRelays, setSummary, importAccounts }
}

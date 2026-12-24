import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import { journalDomainDatabasePath } from '../native-chat/agent-session-journal/database/journal-host-database'
import { readToolUsage } from '../stats/tool-usage'
import { ipcMain } from 'electron'
import type { StatsCollector } from '../stats/collector'

export function registerStatsHandlers(stats: StatsCollector): void {
  let pending: ReturnType<typeof readToolUsage> | undefined
  ipcMain.handle('stats:toolUsage', () => {
    pending ??= readToolUsage(journalDomainDatabasePath(getProfileUserDataPath())).finally(() => {
      pending = undefined
    })
    return pending
  })
  ipcMain.handle('stats:summary', () => {
    return stats.getSummary()
  })
}

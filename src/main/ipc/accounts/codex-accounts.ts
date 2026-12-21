import { probeRelay } from '../../codex-accounts/relay-models'
import { manageCodexRelays } from '../../codex-accounts/codex-relays'
import {
  isCodexRelayId,
  type CodexRelayAction
} from '../../../shared/agent-accounts/codex/codex-relay'
import { ipcMain } from 'electron'
import type { CodexAccountService } from '../../codex-accounts/service'
import type { CodexAccountAddTarget } from '../../codex-accounts/account-management/codex-account-service-types'
import type { CodexAccountSelectionTarget } from '../../../shared/agent-accounts/codex/codex-selection-lane'
import { broadcastCodexPendingLoginUrl } from './codex-pending-login-url-broadcast'
import { openAccountSignInLink } from './account-sign-in-link-opener'
import { listRecordedCodexPaneLanes } from '../../codex/configuration/homes/codex-pane-account-registry'
import {
  forgetStaleCodexPanes,
  listStaleCodexPanes
} from '../../codex/configuration/homes/codex-stale-pane-accounts'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'

export function registerCodexAccountHandlers(
  codexAccounts: CodexAccountService,
  getSettings?: () => GlobalSettings,
  ipc: IpcHandleRegistrar = ipcMain,
  options: { registerStartupListeners?: boolean } = {}
): void {
  if (options.registerStartupListeners !== false) {
    // Settings reads the current link on mount; broadcasts carry later changes.
    codexAccounts.onPendingLoginUrlChanged(broadcastCodexPendingLoginUrl)
    codexAccounts.setWslLoginUrlOpener((url) => openAccountSignInLink('codex', url))
  }
  ipc.handle('codexAccounts:listStalePanes', (_event, args: { ptyIds?: unknown }) => {
    const settings = getSettings?.()
    if (!settings || !Array.isArray(args?.ptyIds)) {
      return []
    }
    return listStaleCodexPanes({
      ptyIds: args.ptyIds.filter((ptyId): ptyId is string => typeof ptyId === 'string'),
      settings
    })
  })
  ipc.handle('codexAccounts:listRecordedPaneLanes', (_event, args: { ptyIds?: unknown }) => {
    if (!Array.isArray(args?.ptyIds)) {
      return {}
    }
    return listRecordedCodexPaneLanes(
      args.ptyIds.filter((ptyId): ptyId is string => typeof ptyId === 'string')
    )
  })
  ipc.handle('codexAccounts:forgetStalePanes', (_event, args: { ptyIds?: unknown }) => {
    if (!Array.isArray(args?.ptyIds)) {
      return
    }
    forgetStaleCodexPanes(args.ptyIds.filter((ptyId): ptyId is string => typeof ptyId === 'string'))
  })
  async function releasePrevious(sessionId: string, accountId: string | null) {
    const { getStructuredAgentSessionHost } =
      await import('../../native-chat/agent-session-wire/host/structured-agent-session-registry')
    const host = getStructuredAgentSessionHost()
    if (host?.sessionAgent(sessionId) === 'codex') {
      await host.releaseOffAccount(
        sessionId,
        () => (getSettings?.().codexChatAccountIds?.[sessionId] ?? null) === accountId
      )
    }
  }
  ipc.handle('relays:probe', (_event, id: string, refresh?: boolean) =>
    probeRelay(id, refresh === true)
  )
  ipc.handle('relays:manage', async (_event, action: CodexRelayAction) => {
    const releases: Promise<void>[] = []
    const rows = await manageCodexRelays(action, (from, to) => {
      for (const session of codexAccounts.runtimeHomeService.replaceChatRelay(from, to)) {
        releases.push(releasePrevious(session, to))
      }
    })
    await Promise.allSettled(releases)
    return rows
  })
  ipc.handle(
    'codexAccounts:selectChat',
    async (_event, sessionId: string, accountId: string | null) => {
      if (isCodexRelayId(accountId)) {
        const rows = await manageCodexRelays({ type: 'list' }, () => {})
        if (!rows.some((row) => row.id === accountId)) {
          throw new Error('Codex relay unavailable')
        }
      }
      codexAccounts.runtimeHomeService.selectChatAccount(sessionId, accountId)
      await releasePrevious(sessionId, accountId)
    }
  )
  ipc.handle('codexAccounts:list', () => codexAccounts.listAccounts())
  ipc.handle('codexAccounts:add', (_event, args?: CodexAccountAddTarget) =>
    codexAccounts.addAccount(args)
  )
  ipc.handle('codexAccounts:cancelPendingLogin', () => codexAccounts.cancelPendingLogin())
  ipc.handle('codexAccounts:pendingLoginUrl', () => codexAccounts.getPendingLoginUrl())
  ipc.handle(
    'codexAccounts:reauthenticate',
    (_event, args: { accountId: string; activateIfSelectionWasEmpty?: boolean }) =>
      codexAccounts.reauthenticateAccount(args.accountId, {
        activateIfSelectionWasEmpty: args.activateIfSelectionWasEmpty === true
      })
  )
  ipc.handle('codexAccounts:remove', (_event, args: { accountId: string }) =>
    codexAccounts.removeAccount(args.accountId)
  )
  ipc.handle(
    'codexAccounts:rename',
    (_event, args: { accountId: string; displayName: string | null }) =>
      codexAccounts.renameAccount(args.accountId, args.displayName)
  )
  ipc.handle(
    'codexAccounts:select',
    (_event, args: { accountId: string | null } & CodexAccountSelectionTarget) => {
      if (!args.runtime) {
        // Legacy renderers omit runtime; infer it from the account so valid WSL selection still works.
        return codexAccounts.selectAccount(args.accountId)
      }
      return codexAccounts.selectAccountForTarget(args.accountId, args)
    }
  )
}

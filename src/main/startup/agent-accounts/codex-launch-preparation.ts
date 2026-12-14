import { createCodexRuntimeHomeLaunchPreparation } from '../../codex/configuration/homes/codex-runtime-home-launch-preparation'
import { mainProcessState as state } from '../main-process-state'

export const prepareCodexRuntimeHomeForLaunch = createCodexRuntimeHomeLaunchPreparation({
  getRuntimeHome: () => state.core.codexRuntimeHome,
  getSettings: () => state.store?.getSettings()
})

/** Launch preparation and side-effect-free catalog reads must resolve one account-home key. */
export const codexStructuredLaunchHomeResolvers = {
  prepareCodexStructuredLaunch: ({
    launchEnv,
    sessionId
  }: {
    launchEnv: NodeJS.ProcessEnv
    sessionId?: string
  }) => prepareCodexRuntimeHomeForLaunch(undefined, launchEnv, undefined, chatAccountId(sessionId)),
  // Throw like preparation: null would silently key the catalog to the system home instead of the account.
  resolveCodexStructuredLaunchHome: ({
    launchEnv,
    sessionId
  }: {
    launchEnv: NodeJS.ProcessEnv
    sessionId?: string
  }) => {
    const runtimeHome = state.core.codexRuntimeHome
    if (!runtimeHome) {
      throw new Error('Codex runtime home service is not initialized')
    }
    const id = chatAccountId(sessionId)
    if (id !== undefined) {
      return runtimeHome.chatAccountHome(id)
    }
    return runtimeHome.resolveHostCodexHomePathForLaunchReadOnly(launchEnv)
  }
}

function chatAccountId(sessionId?: string): string | undefined {
  const pins = state.store?.getSettings().codexChatAccountIds
  return sessionId && pins && Object.hasOwn(pins, sessionId) ? pins[sessionId] : undefined
}

import type { CodexAppServerConnection } from '../codex/app-server/codex-app-server-connection-types'
import { startChatBridge, chatBridgeToken } from './chat-bridge/server'
import { relayPromptState } from './relay-prompts'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  codexRelayBaseUrl,
  isCodexRelayId,
  type CodexRelay,
  type CodexRelayAction
} from '../../shared/agent-accounts/codex/codex-relay'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { getSecretStore } from '../../shared/secure-storage/secret-store'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'

type SavedRelay = CodexRelay & { sealed: string; promptId?: string }
const queues = new Map<string, Promise<void>>()
const relayRoot = (): string => join(getProfileUserDataPath(), 'codex-relays')
const file = (): string => join(relayRoot(), 'providers.json')

export function codexRelayHome(id: string): string {
  if (!isCodexRelayId(id)) {
    throw new Error('Invalid Codex relay')
  }
  return join(relayRoot(), id)
}

async function readRelays(path: string): Promise<SavedRelay[]> {
  try {
    const rows: SavedRelay[] = JSON.parse(await readFile(path, 'utf8'))
    if (
      !Array.isArray(rows) ||
      !rows.every(
        (row) =>
          isCodexRelayId(row.id) &&
          (row.promptId === undefined || isCodexRelayId(row.promptId)) &&
          typeof row.name === 'string' &&
          (row.chatCompletions === undefined || typeof row.chatCompletions === 'boolean') &&
          typeof row.sealed === 'string' &&
          typeof row.baseUrl === 'string' &&
          codexRelayBaseUrl(row.baseUrl) === row.baseUrl
      )
    ) {
      throw new Error('Invalid Codex relay data')
    }
    return rows
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return []
    }
    throw new Error('Could not read Codex relays')
  }
}

export async function listPromptRelays() {
  return (await readRelays(file())).map((row) => ({
    id: row.promptId ?? row.id,
    name: row.name,
    chatCompletions: row.chatCompletions === true
  }))
}

export function manageCodexRelays(
  action: CodexRelayAction,
  replaceSelection: (from: string, to: string) => void
): Promise<CodexRelay[]> {
  const path = file()
  return runKeyedSerializedOperation(queues, path, async () => {
    const rows = await readRelays(path)
    if (action.type !== 'list') {
      const current = rows.find((row) => row.id === action.id)
      if (action.id !== undefined && !current) {
        throw new Error('Codex relay unavailable')
      }
      // A new home makes idle sessions retire their old server before the next turn.
      let id = `relay-${randomUUID()}`
      if (action.type === 'remove' && current) {
        rows.splice(rows.indexOf(current), 1)
      } else if (action.type === 'save') {
        const name = action.name.trim()
        const baseUrl = codexRelayBaseUrl(action.baseUrl)
        const chatCompletions = action.chatCompletions ?? current?.chatCompletions ?? false
        let key = action.apiKey?.trim()
        if (typeof chatCompletions !== 'boolean') {
          throw new Error('Invalid relay protocol')
        }
        if (
          !key &&
          current &&
          current.baseUrl === baseUrl &&
          !!current.chatCompletions !== chatCompletions
        ) {
          key = unsealKey(current)
        }
        if (
          !name ||
          name.length > 64 ||
          !baseUrl ||
          /[\r\n]/.test(name) ||
          rows.some((row) => row !== current && row.name.toLowerCase() === name.toLowerCase())
        ) {
          throw new Error('Invalid Codex relay name or URL')
        }
        let sealed: string
        if (!key && current && current.baseUrl === baseUrl) {
          id = current.id
          sealed = current.sealed
        } else {
          if (!key || !/^[!-~]{1,8192}$/.test(key)) {
            throw new Error('Invalid Codex relay key')
          }
          const store = getSecretStore()
          if (!store.isEncryptionAvailable() || store.describeProtectionGap() !== null) {
            throw new Error('Codex relay secure storage unavailable')
          }
          sealed = store.encryptString(JSON.stringify({ id, baseUrl, key })).toString('base64')
        }
        rows[current ? rows.indexOf(current) : rows.length] = {
          id,
          name,
          baseUrl,
          sealed,
          // Keep plugin selections stable while a credential change rotates the account home.
          promptId: current?.promptId ?? current?.id ?? id,
          chatCompletions
        }
      } else {
        throw new Error('Invalid Codex relay operation')
      }
      await mkdir(dirname(path), { recursive: true, mode: 0o700 })
      await writeFileDurable(durableWriteTempPath(path), path, JSON.stringify(rows), 0o600)
      if (current && current.id !== id) {
        // Deleted relays leave a missing selection. Never reroute history automatically.
        replaceSelection(current.id, id)
      }
    }
    return rows.map(({ id, name, baseUrl, chatCompletions }) => ({
      id,
      name,
      baseUrl,
      chatCompletions
    }))
  })
}

async function selectedRelay(id: string, home: string) {
  const row = (await readRelays(file())).find((item) => item.id === id)
  if (!row || home !== codexRelayHome(id)) {
    throw new Error('Codex relay unavailable. Select an account for this chat.')
  }
  return row
}

export async function validateRelayHome(id: string, home: string) {
  await selectedRelay(id, home)
  return id
}

// Codex pins the provider ID on resume. Keep openai and change only the private server's endpoint.
export async function codexRelayLaunch(id: string, home: string) {
  const row = await selectedRelay(id, home)
  const promptId = row.promptId ?? id
  const needsBridge = () => !!row.chatCompletions || !!relayPromptState(promptId)
  const bridge = needsBridge()
    ? await startChatBridge(
        id,
        row.baseUrl,
        unsealKey(row),
        promptId,
        row.chatCompletions ? 'chat' : 'responses'
      )
    : null
  const baseUrl = bridge?.url ?? row.baseUrl
  return {
    close: bridge?.close,
    routeChanged: () => needsBridge() !== Boolean(bridge),
    args: [
      '-c',
      'model_provider="openai"',
      '-c',
      `openai_base_url=${JSON.stringify(baseUrl)}`,
      '-c',
      'cli_auth_credentials_store="ephemeral"'
    ]
  }
}

function unsealKey(row: SavedRelay): string {
  const secret = JSON.parse(getSecretStore().decryptString(Buffer.from(row.sealed, 'base64')))
  if (
    secret.id !== row.id ||
    secret.baseUrl !== row.baseUrl ||
    typeof secret.key !== 'string' ||
    !secret.key
  ) {
    throw new Error('Invalid relay credentials')
  }
  return secret.key
}

export async function relayCredentials(id: string) {
  const row = await selectedRelay(id, codexRelayHome(id))
  return { baseUrl: row.baseUrl, key: unsealKey(row) }
}

export async function loginCodexRelay(
  connection: Pick<CodexAppServerConnection, 'request'>,
  id: string,
  home: string,
  cwd: string
): Promise<{ hasModelCatalog: boolean }> {
  const row = await selectedRelay(id, home)
  const result = await connection.request('config/read', { cwd })
  const config = result && typeof result === 'object' && 'config' in result ? result.config : null
  if (
    !config ||
    typeof config !== 'object' ||
    !('openai_base_url' in config) ||
    typeof config.openai_base_url !== 'string' ||
    !('model_provider' in config) ||
    config.model_provider !== 'openai' ||
    !('cli_auth_credentials_store' in config) ||
    config.cli_auth_credentials_store !== 'ephemeral'
  ) {
    throw new Error('Codex did not accept the isolated relay configuration')
  }
  try {
    const key =
      !row.chatCompletions && config.openai_base_url === row.baseUrl
        ? unsealKey(row)
        : chatBridgeToken(id, config.openai_base_url)
    if (!key) {
      throw new Error('Invalid relay bridge')
    }
    const login = await connection.request('account/login/start', {
      type: 'apiKey',
      apiKey: key
    })
    if (!login || typeof login !== 'object' || !('type' in login) || login.type !== 'apiKey') {
      throw new Error('Unexpected login response')
    }
  } catch {
    throw new Error('Codex relay login failed. Check the saved API key.')
  }
  return { hasModelCatalog: 'model_catalog_json' in config && !!config.model_catalog_json }
}

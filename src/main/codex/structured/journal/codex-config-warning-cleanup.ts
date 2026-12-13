import { unwatchFile, watchFile } from 'node:fs'
import { realpath } from 'node:fs/promises'
import { join, normalize } from 'node:path'
import { getSystemCodexHomePath } from '../../configuration/homes/codex-home-paths'
import type { StructuredAgentSessionHistoryJournal } from '../../../native-chat/agent-session-wire/journal-ingress/structured-agent-session-journal-views'
import type { SqlAgentSessionJournal } from '../../../native-chat/agent-session-journal/journal-sql-store'
import { parse as parseToml } from 'smol-toml'
import { parseAgentJournalItemKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import type {
  AgentJournalItemBody,
  AgentJournalRenderItem
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import {
  openLocalRegularFile,
  readLocalFileBounded
} from '../../../filesystem/local-file-io/local-regular-file-read'
import type { StructuredAgentSessionEventSink } from '../../../native-chat/agent-session-wire/journal-ingress/structured-agent-session-event-sink'

const MAX_CONFIG_BYTES = 1024 * 1024
const MAX_TRACKED_WARNINGS = 128

function ignoredUserKeys(body: AgentJournalItemBody, configPaths: ReadonlySet<string>): string[] {
  if (
    body.kind !== 'status' ||
    body.providerFrame?.provider !== 'codex' ||
    !['notification:configWarning', 'notification:warning'].includes(body.providerFrame.kind)
  ) {
    return []
  }
  const [summary, ...lines] = body.text.trim().split(/\r?\n/)
  const count = /^Codex is ignoring (\d+) unrecognized configuration settings?\./.exec(summary)
  if (!count || Number(count[1]) !== lines.length) {
    return []
  }
  const keys: string[] = []
  for (const line of lines) {
    const match = /^\s*user \((.+)\): `([\w-]+)` is ignored\.$/.exec(line)
    if (!match || !configPaths.has(normalize(match[1]))) {
      return []
    }
    keys.push(match[2])
  }
  return keys
}

async function configPathsFor(path: string): Promise<ReadonlySet<string>> {
  const canonical = await realpath(path).catch(() => path)
  return new Set([normalize(path), normalize(canonical)])
}

async function readConfig(path: string): Promise<object | null> {
  try {
    const { handle, stats } = await openLocalRegularFile(path)
    try {
      const bytes = await readLocalFileBounded(handle, MAX_CONFIG_BYTES, stats.size)
      return parseToml(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    } finally {
      await handle.close()
    }
  } catch {
    return null
  }
}

function warningIdentity(id: string) {
  const identity = parseAgentJournalItemKey(id)
  return identity?.provider === 'orca' &&
    identity.clientMessageId.startsWith('provider-frame:codex:')
    ? identity
    : null
}

export async function clearResolvedSystemCodexWarnings(
  journal: Pick<SqlAgentSessionJournal, 'reads' | 'appendTombstone'>,
  fence: number
): Promise<void> {
  const path = join(getSystemCodexHomePath(), 'config.toml')
  const paths = await configPathsFor(path)
  const warnings: { id: string; keys: string[] }[] = []
  await journal.reads.visitItems({ kinds: ['status'] }, (id, _sequence, body) => {
    if (warnings.length < MAX_TRACKED_WARNINGS) {
      const keys = ignoredUserKeys(body, paths)
      if (keys.length) {
        warnings.push({ id, keys })
      }
    }
  })
  if (!warnings.length) {
    return
  }
  const config = await readConfig(path)
  if (!config) {
    return
  }
  for (const { id, keys } of warnings) {
    const identity = warningIdentity(id)
    if (identity && keys.every((key) => !Object.hasOwn(config, key))) {
      await journal.appendTombstone(identity, { fence })
    }
  }
}

export class CodexConfigWarningCleanup {
  private readonly configPaths: Promise<ReadonlySet<string>>
  private readonly pending = new Map<string, string[]>()
  private readonly lifetime = new AbortController()
  private unbind?: () => void
  private checking = false
  private checkAgain = false
  private watching = false
  private retry?: ReturnType<typeof setTimeout>
  private needsPublish = false

  constructor(
    private readonly sink: StructuredAgentSessionEventSink,
    private readonly path: string
  ) {
    this.configPaths = configPathsFor(path)
    this.unbind = sink.onJournalBound?.(() => {
      const history = sink.journalHistory?.()
      if (history) {
        this.pending.clear()
        void history.reads
          .visitItems({ kinds: ['status'], signal: this.lifetime.signal }, (id, _seq, body) => {
            if (sink.journalHistory?.() === history) {
              void this.track(id, body, history)
            }
          })
          .catch(() => {})
      }
    })
  }

  onCommitted = ({ itemId, body }: AgentJournalRenderItem): void => {
    void this.track(itemId, body, this.sink.journalHistory?.())
  }

  private async track(
    id: string,
    body: AgentJournalItemBody,
    history: StructuredAgentSessionHistoryJournal | null | undefined
  ): Promise<void> {
    if (body.kind !== 'status' || body.providerFrame?.provider !== 'codex') {
      return
    }
    const paths = await this.configPaths
    if (
      this.lifetime.signal.aborted ||
      this.pending.size >= MAX_TRACKED_WARNINGS ||
      this.sink.journalHistory?.() !== history
    ) {
      return
    }
    const keys = ignoredUserKeys(body, paths)
    if (!keys.length) {
      return
    }
    this.pending.set(id, keys)
    if (!this.watching) {
      watchFile(this.path, { persistent: false, interval: 1000 }, this.check)
      this.watching = true
    }
    this.check()
  }

  private check = (): void => {
    if (this.checking) {
      this.checkAgain = true
      return
    }
    this.checking = true
    void this.checkConfig().finally(() => {
      this.checking = false
      if (this.checkAgain && !this.lifetime.signal.aborted) {
        this.checkAgain = false
        this.check()
      }
    })
  }

  private async checkConfig(): Promise<void> {
    const config = await readConfig(this.path)
    if (!config || this.lifetime.signal.aborted) {
      return
    }
    for (const [id, keys] of this.pending) {
      if (keys.some((key) => Object.hasOwn(config, key))) {
        continue
      }
      const identity = warningIdentity(id)
      if (!identity) {
        this.pending.delete(id)
        continue
      }
      const options = { lifecycle: true }
      if (this.sink.tryAppendTombstone) {
        if (!this.sink.tryAppendTombstone(identity, options).accepted) {
          this.scheduleRetry()
          break
        }
      } else {
        this.sink.appendTombstone(identity, options)
      }
      this.pending.delete(id)
      this.needsPublish = true
    }
    if (this.needsPublish) {
      if (this.sink.tryPublish) {
        this.needsPublish = !this.sink.tryPublish().accepted
      } else {
        this.sink.publish()
        this.needsPublish = false
      }
      if (this.needsPublish) {
        this.scheduleRetry()
      }
    }
    if (this.pending.size === 0 && this.watching) {
      unwatchFile(this.path, this.check)
      this.watching = false
    }
  }

  private scheduleRetry(): void {
    this.retry ??= setTimeout(() => {
      this.retry = undefined
      this.check()
    }, 1000).unref()
  }

  dispose(): void {
    this.lifetime.abort()
    this.unbind?.()
    clearTimeout(this.retry)
    if (this.watching) {
      unwatchFile(this.path, this.check)
    }
    this.pending.clear()
  }
}

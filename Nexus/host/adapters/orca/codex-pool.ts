import { profileStamp } from './profile-stamp'
import { join } from 'node:path'
import type { AgentInput } from './agent-input'
import { startCodexServer } from './codex-stdio'

type Server = ReturnType<typeof startCodexServer>
type Idle = { rpc: Server; scope: string; timer: NodeJS.Timeout }
const idle = new Map<string, Idle>()
const closing = new Set<Promise<void>>()

function dispose(rpc: Server) {
  const task = rpc
    .close()
    .catch((error) => console.error(error))
    .finally(() => closing.delete(task))
  closing.add(task)
}

function take(id: string) {
  const entry = idle.get(id)
  if (entry) {
    clearTimeout(entry.timer)
    idle.delete(id)
  }
  return entry
}

function evict(id: string) {
  const entry = take(id)
  if (entry) {
    dispose(entry.rpc)
  }
}

function scopeOf(home: string, cwd: string, input: AgentInput) {
  const files = profileStamp(home, join(home, '..', 'proxy.json'))
  return JSON.stringify([
    home,
    cwd,
    files,
    input.model,
    input.effort,
    input.chat,
    input.chatEdit,
    input.fullAccess,
    input.readOnly,
    !!input.tool,
    !!input.browser,
    !!input.extension
  ])
}

export function acquireCodex(
  home: string,
  cwd: string,
  input: AgentInput,
  receive: Parameters<typeof startCodexServer>[1],
  relayUrl?: string
) {
  const scope = !relayUrl && !input.key ? scopeOf(home, cwd, input) : undefined
  const entry = input.threadId && scope ? take(input.threadId) : undefined
  const reused = entry && entry.scope === scope && entry.rpc.reuse(receive) ? entry.rpc : undefined
  if (entry && !reused) {
    dispose(entry.rpc)
  }
  const rpc = reused ?? startCodexServer(home, receive, input.key, relayUrl)
  return {
    rpc,
    reused: !!reused,
    async release(id?: string) {
      if (!id || !scope || !rpc.available() || input.signal.aborted) {
        return rpc.close()
      }
      evict(id)
      const oldest = idle.keys().next().value
      if (idle.size >= 3 && oldest) {
        evict(oldest)
      }
      const timer = setTimeout(() => evict(id), 90_000)
      timer.unref()
      idle.set(id, { rpc, scope, timer })
    }
  }
}

export async function drainCodexPool() {
  for (const id of idle.keys()) {
    evict(id)
  }
  await Promise.all(closing)
}

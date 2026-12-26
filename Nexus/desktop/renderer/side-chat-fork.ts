import type { Snapshot } from '../../protocol'

// Like Orca's side chat, fork only through a finished assistant reply.
export function sideChatForkPoint(events: Snapshot['events'], sessionId: string) {
  const complete = new Set<string>()
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]
    if (event.sessionId !== sessionId) {
      continue
    }
    if (event.type === 'done' && event.text === '已完成') {
      complete.add(event.runId)
    }
    if (event.type === 'delta' && event.text.trim() && complete.has(event.runId)) {
      return event
    }
  }
}

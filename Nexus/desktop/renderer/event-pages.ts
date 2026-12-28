import type { Snapshot } from '../../protocol'

type Events = Snapshot['events']
type Index = { characters: number; sessions: Map<string, Events> }
const indexes = new WeakMap<Events, Index>()
const empty: Events = []

function index(events: Events) {
  const existing = indexes.get(events)
  if (existing) {
    return existing
  }
  const sessions = new Map<string, Events>()
  let characters = 0
  for (const event of events) {
    characters += event.text.length
    const list = sessions.get(event.sessionId)
    if (list) {
      list.push(event)
    } else {
      sessions.set(event.sessionId, [event])
    }
  }
  const result = { characters, sessions }
  indexes.set(events, result)
  return result
}

export function sessionEvents(events: Events, id: string) {
  return index(events).sessions.get(id) ?? empty
}
export function cacheable(events: Events) {
  return events.length <= 12000 && index(events).characters <= 2 * 1024 * 1024
}
export function appendEvents(last: Events, page: Events) {
  if (!page.length) {
    return last
  }
  if (!last.length) {
    return page
  }
  const previous = index(last)
  const added = index(page)
  const sessions = new Map(previous.sessions)
  for (const [id, entries] of added.sessions) {
    sessions.set(id, (sessions.get(id) ?? empty).concat(entries))
  }
  const events = last.concat(page)
  indexes.set(events, { sessions, characters: previous.characters + added.characters })
  return events
}

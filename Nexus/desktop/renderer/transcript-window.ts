import type { Snapshot } from '../../protocol'
type Events = Snapshot['events']
const page = 24

function before(events: Events, end: number, count: number) {
  for (let i = end - 1; i > 0; i--) {
    if (events[i].type === 'user' && --count === 0) {
      return i
    }
  }
  return 0
}

export function transcriptWindow(events: Events, from?: number) {
  const latest = before(events, events.length, page)
  const index = from === undefined ? latest : events.findIndex((e) => e.sequence >= from)
  const start = index < 0 || index >= latest ? latest : before(events, index + 1, 1)
  let end = events.length
  let next = start
  if (start < latest) {
    let count = 0
    for (let i = start + 1; i < events.length; i++) {
      if (events[i].type !== 'user') {
        continue
      }
      count++
      if (count === page) {
        next = i
      }
      if (count === page * 2) {
        end = i
        break
      }
    }
  }
  return {
    visible: start === 0 && end === events.length ? events : events.slice(start, end),
    previous: start > 0 ? events[before(events, start, page)].sequence : undefined,
    next: end < events.length ? events[next].sequence : undefined
  }
}

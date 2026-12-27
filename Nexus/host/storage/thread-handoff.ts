import type { Database } from '../adapters/orca/runtime'
import { redactString } from '../../core/shared/observability/redactor'
import { contextLimit, inheritedMessages, planMerge } from '../../protocol/merge-history'
import { mergeContext } from './merge'

type Message = ReturnType<typeof inheritedMessages>[number]
function* previous(
  db: Database,
  id: string,
  through: number,
  inherited?: string
): Generator<Message> {
  const rows = db
    .prepare(`SELECT sequence,type,text FROM events
 WHERE sessionId=? AND sequence<=? AND type IN ('user','steer','delta') ORDER BY sequence DESC`)
    .iterate(id, through)
  for (const { sequence, type, text } of rows) {
    if (type === 'user' || type === 'steer' || type === 'delta') {
      yield { sequence: Number(sequence), type, text: String(text) }
    }
  }
  yield* inheritedMessages(inherited).toReversed()
}

export function initialContext(db: Database, id: string) {
  const inherited = mergeContext(db, id)
  const checkpoint = db.prepare('SELECT through FROM thread_handoffs WHERE sessionId=?').get(id)
  if (!checkpoint) {
    return inherited
  }
  const through = Number(checkpoint.through)
  const messages: Message[] = []
  let remaining = contextLimit
  for (const event of previous(db, id, through, inherited)) {
    const last = messages.at(-1)
    const fragment = event.text
    if (last?.type === 'delta' && event.type === 'delta') {
      last.text = fragment + last.text
      last.sequence = event.sequence
    } else {
      messages.push({ sequence: event.sequence, type: event.type, text: fragment })
      remaining -= 48
    }
    remaining -= fragment.length
    if (remaining <= 0) {
      break
    }
  }
  if (!messages.length) {
    return
  }
  // Scrub complete replies, since secrets may span several streamed deltas.
  for (const message of messages) {
    message.text = redactString(message.text)
  }
  const source = { id, title: '当前会话', sequence: through }
  const history: Message[] = []
  let budget = contextLimit - 512
  for (const message of messages) {
    const size = JSON.stringify(message).length + 1
    if (size > budget) {
      if (budget > 128) {
        let text = message.text.slice(-(budget - 96)).toWellFormed()
        while (JSON.stringify(text).length > budget - 96) {
          text = text.slice(Math.ceil(text.length / 4)).toWellFormed()
        }
        history.push({ ...message, text: `…${text}` })
      }
      break
    }
    history.push(message)
    budget -= size
  }
  return planMerge(
    'full',
    [source],
    () => [],
    () => history.toReversed()
  ).context
}

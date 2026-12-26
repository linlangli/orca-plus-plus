import type { Readable } from 'node:stream'
import type { NdjsonRejectedRecord } from '../../shared/json-stream/main-process-ndjson-framer'

/**
 * The stream hook a record reader calls so a relay acks only what the chat actually took: a
 * paused reader (a journal drain) leaves lines in the stream or its framer, and a crash then must
 * replay them. A reader that never claims keeps acks on what was handed on.
 */
export type ProviderRelayRecordTaking = {
  claim: () => void
  taken: () => void
  /** The reader dropped lines without a record each, so its count no longer lines up. */
  uncounted: () => void
  /** The daemon seq of the record the reader is handling now; null when the count can't say. */
  seq?: () => number | null
}

/**
 * A framer's record callbacks, counted against a relayed stream's `relayRecords` (claimed now), so
 * its acks never pass a record the reader hasn't handled. A plain stream's callbacks are unchanged.
 */
export function countedRelayRecords(
  stream: Pick<Readable, 'on'> & { relayRecords?: ProviderRelayRecordTaking },
  onRecord: (record: unknown, line: string) => void,
  onRejected: (rejected: NdjsonRejectedRecord) => void
): {
  /** `lines`: how many read lines the record stands for (a merged run is one record). */
  onRecord: (record: unknown, line: string, lines?: number) => void
  onRejected: typeof onRejected
} {
  const records = stream.relayRecords
  if (!records) {
    return { onRecord, onRejected }
  }
  records.claim()
  return {
    onRecord: (record, line, lines = 1) => {
      try {
        onRecord(record, line)
      } finally {
        for (let taken = 0; taken < lines; taken++) {
          records.taken()
        }
      }
    },
    onRejected: (rejected) => {
      try {
        onRejected(rejected)
      } finally {
        if (rejected.kind === 'line-too-long' && rejected.droppedCompleteRecords) {
          records.uncounted()
        } else {
          records.taken()
        }
      }
    }
  }
}

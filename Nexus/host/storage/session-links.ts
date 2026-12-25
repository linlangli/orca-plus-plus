import type { Database } from '../adapters/orca/runtime'
import { mergeContext } from './merge'
export class SessionLinks {
  constructor(private db: Database) {}
  impact(matches: (id: string) => boolean) {
    return this.db
      .prepare(
        'SELECT s.id,s.title,COUNT(q.id) AS queued FROM sessions s LEFT JOIN message_queue q ON s.id=q.sessionId GROUP BY s.id'
      )
      .all()
      .filter((s) => matches(String(s.id)))
      .map((s) => ({ title: String(s.title), queued: Number(s.queued) }))
  }
  mergedHistory(id: string) {
    return mergeContext(this.db, id)
  }
  unused(id: string) {
    return !!this.db.prepare('SELECT 1 FROM sessions WHERE id=? AND runId IS NULL').get(id)
  }
  inherited(id: string) {
    const row = this.db
      .prepare("SELECT context FROM session_merges WHERE sessionId=? AND request='{}'")
      .get(id)
    return typeof row?.context === 'string' ? row.context : undefined
  }
  carry(id: string, context: string) {
    this.db
      .prepare(
        `INSERT INTO session_merges(sessionId,request,summary,context) SELECT id,'{}',0,? FROM sessions WHERE id=? AND runId IS NULL`
      )
      .run(context, id)
  }
}

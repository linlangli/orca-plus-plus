import type { Database } from '../adapters/orca/runtime'
import {
  maxQueue,
  queuedMessage,
  editHold,
  revokedHold,
  type Delivery,
  type QueueView
} from '../../protocol/delivery'
import { imageInputs } from '../../protocol/images'
import { transaction } from './transaction'

export const emptyQueue: QueueView = { version: 0, paused: null, items: [] }

function changed(): never {
  throw new Error('队列已更新，请核对最新内容')
}
function state(row: Record<string, unknown>): QueueView {
  return {
    version: Number(row.version),
    paused: typeof row.paused === 'string' ? row.paused : null,
    items: []
  }
}
function item(row: Record<string, unknown>) {
  return queuedMessage.parse({
    id: row.id,
    imageCount: row.n ?? undefined,
    prompt: row.prompt,
    citations: JSON.parse(String(row.refs))
  })
}

export class MessageQueue {
  constructor(private readonly db: Database) {}
  images(id: string) {
    const row = this.db.prepare('SELECT data FROM queued_images WHERE id=?').get(id)
    return row ? imageInputs.parse(JSON.parse(String(row.data))) : undefined
  }
  recover() {
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS queued_images(id TEXT PRIMARY KEY REFERENCES message_queue(id) ON DELETE CASCADE,n INTEGER NOT NULL,data TEXT NOT NULL)'
    )
    this.db
      .prepare(`UPDATE queue_state SET version=version+1, paused='主机已重启，请核对后继续'
      WHERE paused IS NOT ? AND sessionId IN (SELECT sessionId FROM message_queue)`)
      .run(revokedHold)
  }
  routes() {
    return new Map(
      this.db
        .prepare('SELECT id,account FROM message_queue')
        .all()
        .map((r) => [String(r.id), String(r.account)])
    )
  }
  views() {
    const map = new Map<string, QueueView>()
    for (const row of this.db
      .prepare('SELECT sessionId,version,paused FROM queue_state')
      .iterate()) {
      map.set(String(row.sessionId), state(row))
    }
    for (const row of this.db
      .prepare(
        'SELECT m.id,sessionId,prompt,refs,n FROM message_queue m LEFT JOIN queued_images USING(id) ORDER BY m.position,m.rowid'
      )
      .iterate()) {
      map.get(String(row.sessionId))?.items.push(item(row))
    }
    return map
  }

  session(sessionId: string) {
    const row = this.db
      .prepare(`SELECT s.runId,s.status,s.threadId,s.editTools,w.path,w.kind,w.id,coalesce(q.version,0) AS version,q.paused
      FROM sessions s JOIN workspaces w ON w.id=s.workspaceId LEFT JOIN queue_state q ON s.id=q.sessionId
      WHERE s.id=? AND w.archived=0 AND s.id NOT IN (SELECT id FROM archived_sessions)`)
      .get(sessionId)
    if (!row) {
      throw new Error('会话不存在或已归档')
    }
    const items = this.db
      .prepare(
        'SELECT m.*,n FROM message_queue m LEFT JOIN queued_images USING(id) WHERE sessionId=? ORDER BY m.position,m.rowid'
      )
      .all(sessionId)
      .map((r) => ({
        ...item(r),
        device: typeof r.device === 'string' ? r.device : undefined,
        account: String(r.account)
      }))
    return {
      ...state(row),
      items,
      runId: String(row.runId),
      status: String(row.status),
      hasThread: !!row.threadId,
      canEdit: !row.threadId || !!row.editTools,
      workspaceId: String(row.id),
      root: String(row.path),
      chat: row.kind === 'chat'
    }
  }

  private bump(sessionId: string, paused: string | null) {
    this.db
      .prepare(`INSERT INTO queue_state VALUES(?,1,?) ON CONFLICT(sessionId)
      DO UPDATE SET paused=excluded.paused,version=version+1`)
      .run(sessionId, paused)
  }
  atVersion(sessionId: string, version: number) {
    return !!this.db
      .prepare('SELECT 1 FROM queue_state WHERE sessionId=? AND version=?')
      .get(sessionId, version)
  }
  pause(sessionId: string, reason: string) {
    this.db
      .prepare(`UPDATE queue_state SET version=version+1, paused=? WHERE sessionId=? AND paused IS NOT ?
      AND EXISTS(SELECT 1 FROM message_queue WHERE sessionId=?)`)
      .run(reason, sessionId, revokedHold, sessionId)
  }
  revoked(device: string) {
    this.db
      .prepare(`UPDATE queue_state SET paused=?,version=version+1
      WHERE sessionId IN (SELECT sessionId FROM message_queue WHERE device=?)`)
      .run(revokedHold, device)
  }
  private available(id: string) {
    if (
      this.db
        .prepare(
          `SELECT id FROM runs WHERE id=? UNION ALL SELECT id FROM supplements WHERE id=? UNION ALL SELECT id FROM message_queue WHERE id=?`
        )
        .get(id, id, id)
    ) {
      throw new Error('消息已受理，请核对会话记录')
    }
  }
  mutate(
    sessionId: string,
    action: Exclude<Delivery, { kind: 'steer' | 'promote' }>,
    account: string,
    device?: string,
    revalidate?: (account: string) => string
  ) {
    return transaction(this.db, () => {
      const q = this.session(sessionId)
      if (q.version !== action.version) {
        changed()
      }
      const id = 'id' in action ? action.id : ''
      const target = q.items.find((i) => i.id === id)
      const edit = this.db.prepare(
        'UPDATE message_queue SET prompt=?,refs=?,account=?,device=? WHERE sessionId=? AND id=?'
      )
      if (action.kind === 'enqueue') {
        if (
          q.runId !== action.runId ||
          (!['running', 'approval'].includes(q.status) && !q.paused)
        ) {
          changed()
        }
        if (q.items.length >= maxQueue) {
          throw new Error(`最多排队 ${maxQueue} 条消息`)
        }
        this.available(id)
        const refs = JSON.stringify(action.citations)
        this.bump(sessionId, q.paused)
        this.db
          .prepare(`INSERT INTO message_queue(id,sessionId,prompt,refs,device,account,position)
          SELECT ?,?,?,?,?,?,COALESCE(MAX(position),0)+1 FROM message_queue WHERE sessionId=?`)
          .run(id, sessionId, action.prompt, refs, device ?? null, account, sessionId)
        if (action.images?.length) {
          this.db
            .prepare('INSERT INTO queued_images VALUES(?,?,?)')
            .run(id, action.images.length, JSON.stringify(action.images))
        }
      } else {
        if (!q.items.length || (id && !target)) {
          changed()
        }
        if (device && q.items.some((i) => i.citations.length || i.imageCount)) {
          throw new Error('含附件的队列请在执行主机处理')
        }
        if (device && q.paused === revokedHold) {
          throw new Error('设备授权已撤销，请在执行主机核对')
        }
        if (action.kind === 'move') {
          if (!target || action.to >= q.items.length) {
            changed()
          }
          q.items.splice(q.items.indexOf(target), 1)
          q.items.splice(action.to, 0, target)
          const setPosition = this.db.prepare(
            'UPDATE message_queue SET position=? WHERE sessionId=? AND id=?'
          )
          q.items.forEach((item, index) => setPosition.run(index, sessionId, item.id))
          this.bump(sessionId, q.paused)
        } else if (action.kind === 'clear') {
          this.db.prepare('DELETE FROM message_queue WHERE sessionId=?').run(sessionId)
          this.bump(sessionId, null)
        } else if (action.kind === 'remove') {
          this.remove(sessionId, id)
        } else if (action.kind === 'pause') {
          if (q.paused) {
            changed()
          }
          this.bump(sessionId, editHold)
        } else {
          if (!q.paused) {
            changed()
          }
          if (action.kind === 'update' && target) {
            edit.run(
              action.prompt,
              JSON.stringify(action.detach ? [] : target.citations),
              revalidate?.(target.account) ?? account,
              device ?? null,
              sessionId,
              id
            )
          }
          const resume = action.kind === 'resume' || action.resume
          if (resume && q.paused !== editHold) {
            if (action.kind !== 'resume') {
              changed()
            }
            const renew = this.db.prepare(
              'UPDATE message_queue SET account=?,device=? WHERE sessionId=? AND id=?'
            )
            for (const item of q.items) {
              renew.run(revalidate?.(item.account) ?? account, device ?? null, sessionId, item.id)
            }
          }
          this.bump(sessionId, resume ? null : q.paused)
        }
      }
      const size = this.db
        .prepare(
          'SELECT sum(length(CAST(prompt AS BLOB))+length(CAST(refs AS BLOB))) AS bytes FROM message_queue'
        )
        .get()
      if (Number(size?.bytes) > 1024 * 1024) {
        throw new Error('主机等待发送的消息过多，请先整理队列')
      }
      return q.version + 1
    })
  }

  private remove(sessionId: string, id: string) {
    if (
      !this.db.prepare('DELETE FROM message_queue WHERE id=? AND sessionId=?').run(id, sessionId)
        .changes
    ) {
      changed()
    }
    this.db
      .prepare(`UPDATE queue_state SET version=version+1,
      paused=CASE WHEN EXISTS(SELECT 1 FROM message_queue WHERE sessionId=?) THEN paused END WHERE sessionId=?`)
      .run(sessionId, sessionId)
  }
  admit(sessionId: string, id: string, version?: number) {
    const head = this.db
      .prepare(`SELECT m.id,q.version,q.paused FROM queue_state q JOIN message_queue m ON m.sessionId=q.sessionId
      WHERE q.sessionId=? ORDER BY m.position,m.rowid LIMIT 1`)
      .get(sessionId)
    if (version !== undefined) {
      if (head?.id !== id || head.version !== version || head.paused) {
        changed()
      }
      this.remove(sessionId, id)
    } else if (head) {
      throw new Error('会话还有排队消息，请先核对队列')
    } else {
      this.available(id)
    }
  }

  checkSteer(id: string, runId: string, body: string) {
    const previous = this.db.prepare('SELECT runId,body FROM supplements WHERE id=?').get(id)
    if (!previous) {
      this.available(id)
      return false
    }
    if (previous.runId !== runId || previous.body !== body) {
      changed()
    }
    return true
  }
  delivered(sessionId: string, runId: string, id: string, body: string, promoted: boolean) {
    transaction(this.db, () => {
      if (promoted) {
        this.remove(sessionId, id)
      }
      this.db.prepare('INSERT INTO supplements VALUES(?,?,?)').run(id, runId, body)
      this.db
        .prepare("INSERT INTO events(sessionId,runId,type,text) VALUES(?,?,'steer',?)")
        .run(sessionId, runId, body)
    })
  }
}

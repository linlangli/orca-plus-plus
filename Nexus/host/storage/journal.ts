import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { basename } from 'node:path'
import { Database } from '../adapters/orca/runtime'
import { snapshotSchema, type EventType, type Session, type Snapshot } from '../../protocol'

const schema = `
 CREATE TABLE identity(hostId TEXT PRIMARY KEY);
 CREATE TABLE workspaces(id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE, name TEXT NOT NULL);
 CREATE TABLE sessions(id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id),
   title TEXT NOT NULL, status TEXT NOT NULL, runId TEXT, approvalId TEXT UNIQUE, threadId TEXT UNIQUE);
 CREATE TABLE runs(id TEXT PRIMARY KEY, sessionId TEXT NOT NULL REFERENCES sessions(id), prompt TEXT NOT NULL);
 CREATE TABLE events(sequence INTEGER PRIMARY KEY, sessionId TEXT NOT NULL REFERENCES sessions(id),
   runId TEXT NOT NULL REFERENCES runs(id), type TEXT NOT NULL, text TEXT NOT NULL);
 PRAGMA user_version=1;
`
const publicColumns = `id,workspaceId,title,status,runId,approvalId,
 CASE WHEN approvalId IS NOT NULL THEN
 (SELECT text FROM events WHERE events.runId=sessions.runId AND type='approval'
 ORDER BY sequence DESC LIMIT 1) END AS approvalText`

export class Journal {
  readonly hostId: string
  private readonly db: Database
  constructor(path: string) {
    const db = new Database(path)
    this.db = db
    try {
      const version = db.pragma('user_version', { simple: true })
      if (version !== 0 && version !== 1) {
        throw new Error('数据库版本不兼容，请升级 Nexus')
      }
      db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL')
      this.hostId = this.transaction(() => {
        if (version === 0) {
          db.exec(schema)
          db.prepare('INSERT INTO identity VALUES (?)').run(randomUUID())
        }
        const hostId = db.prepare('SELECT hostId FROM identity').get()?.hostId
        if (typeof hostId !== 'string') {
          throw new Error('缺少主机身份')
        }
        db.exec(`INSERT INTO events(sessionId,runId,type,text)
         SELECT id,runId,'error','执行主机曾中断，请先核对上一轮结果。' FROM sessions
         WHERE status IN ('running','approval','stopping');
         UPDATE sessions SET status='interrupted', approvalId=NULL WHERE status IN ('running','approval','stopping')`)
        return hostId
      })
    } catch (error) {
      db.close()
      throw error
    }
  }
  close() {
    this.db.close()
  }

  private transaction<T>(action: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      if (this.db.isTransaction) {
        this.db.exec('ROLLBACK')
      }
      throw error
    }
  }

  snapshot(after: number): Snapshot {
    const workspaces = this.db.prepare('SELECT id,path,name FROM workspaces ORDER BY rowid').all()
    const sessions = this.db.prepare(`SELECT ${publicColumns} FROM sessions ORDER BY rowid`).all()
    const events = this.db
      .prepare(
        'SELECT sequence,sessionId,runId,type,text FROM events WHERE sequence>? ORDER BY sequence LIMIT 64'
      )
      .all(after)
    return snapshotSchema.parse({
      hostId: this.hostId,
      hostName: hostname(),
      workspaces,
      sessions,
      events
    })
  }

  open(path: string): string {
    return this.transaction(() => {
      const existing = this.db
        .prepare(
          'SELECT s.id FROM sessions s JOIN workspaces w ON s.workspaceId=w.id WHERE w.path=? ORDER BY s.rowid LIMIT 1'
        )
        .get(path)
      if (existing) {
        return String(existing.id)
      }
      const workspaceId = randomUUID()
      this.db
        .prepare('INSERT INTO workspaces VALUES (?,?,?)')
        .run(workspaceId, path, basename(path) || path)
      return this.create(workspaceId, randomUUID())
    })
  }

  create(workspaceId: string, id: string) {
    const existing = this.db.prepare('SELECT workspaceId FROM sessions WHERE id=?').get(id)
    if (existing) {
      if (existing.workspaceId !== workspaceId) {
        throw new Error('会话请求已用于其他工作树')
      }
      return id
    }
    if (!this.db.prepare('SELECT 1 FROM workspaces WHERE id=?').get(workspaceId)) {
      throw new Error('未找到工作树')
    }
    this.db
      .prepare("INSERT INTO sessions(id,workspaceId,title,status) VALUES (?,?,'新会话','idle')")
      .run(id, workspaceId)
    return id
  }

  begin(sessionId: string, runId: string, prompt: string) {
    return this.transaction(() => {
      const previous = this.db.prepare('SELECT sessionId,prompt FROM runs WHERE id=?').get(runId)
      if (previous) {
        if (previous.sessionId !== sessionId || previous.prompt !== prompt) {
          throw new Error('请求标识已用于其他内容')
        }
        return null
      }
      const row = this.db
        .prepare(
          `SELECT s.status,s.threadId,w.path FROM sessions s JOIN workspaces w ON s.workspaceId=w.id WHERE s.id=?`
        )
        .get(sessionId)
      if (!row) {
        throw new Error('未找到会话')
      }
      if (['running', 'approval', 'stopping'].includes(String(row.status))) {
        throw new Error('本会话已有任务正在执行')
      }
      this.db.prepare('INSERT INTO runs VALUES (?,?,?)').run(runId, sessionId, prompt)
      this.db
        .prepare(
          `UPDATE sessions SET status='running',title=CASE WHEN runId IS NULL THEN ? ELSE title END,runId=? WHERE id=?`
        )
        .run([...prompt.split('\n')[0]].slice(0, 30).join(''), runId, sessionId)
      this.event(sessionId, runId, 'user', prompt)
      return {
        cwd: String(row.path),
        threadId: typeof row.threadId === 'string' ? row.threadId : undefined
      }
    })
  }

  thread(sessionId: string, runId: string, id: string) {
    const changed = this.db
      .prepare(
        'UPDATE sessions SET threadId=? WHERE id=? AND runId=? AND (threadId IS NULL OR threadId=?)'
      )
      .run(id, sessionId, runId, id)
    if (!changed.changes) {
      throw new Error('Codex 线程与当前会话不匹配')
    }
  }

  event(sessionId: string, runId: string, type: EventType, text: string) {
    this.db
      .prepare('INSERT INTO events(sessionId,runId,type,text) VALUES (?,?,?,?)')
      .run(sessionId, runId, type, text)
  }

  transition(
    sessionId: string,
    runId: string,
    status: Session['status'],
    type: EventType,
    text: string,
    approvalId: string | null = null
  ) {
    this.transaction(() => {
      const result = this.db
        .prepare('UPDATE sessions SET status=?,approvalId=? WHERE id=? AND runId=?')
        .run(status, approvalId, sessionId, runId)
      if (!result.changes) {
        throw new Error('旧任务已失效')
      }
      this.event(sessionId, runId, type, text)
    })
  }
}

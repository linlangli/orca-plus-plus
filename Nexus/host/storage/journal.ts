import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { basename } from 'node:path'
import { Database } from '../adapters/orca/runtime'
import {
  snapshotSchema,
  type Entity,
  type EventType,
  type Session,
  type Snapshot
} from '../../protocol'
import type { MergeInput } from '../../protocol/merge'
import { createMerge, mergeContext, allMergeSources } from './merge'
import { publicColumns, schema, workspaceSchema } from './session-schema'
import { ChangeLog, changeSchema } from './change-log'

export class Journal {
  readonly hostId: string
  readonly changes: ChangeLog
  private readonly boot = randomUUID()
  private readonly db: Database
  constructor(path: string) {
    const db = new Database(path)
    this.db = db
    this.changes = new ChangeLog(db)
    try {
      const version = db.pragma('user_version', { simple: true })
      if (version !== 0 && version !== 1 && version !== 2 && version !== 3) {
        throw new Error('数据库版本不兼容，请升级 Nexus')
      }
      db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL')
      this.hostId = this.transaction(() => {
        if (version === 0) {
          db.exec(schema)
          db.prepare('INSERT INTO identity VALUES (?)').run(randomUUID())
        }
        if (version < 2) {
          db.exec(workspaceSchema)
        }
        if (version < 3) {
          db.exec(changeSchema)
        }
        this.changes.recover()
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

  snapshot(after: number, known?: string): Snapshot | null {
    const info = this.db
      .prepare('SELECT total_changes() AS changes, COALESCE(MAX(sequence),0) AS cursor FROM events')
      .get()
    const revision = `${this.boot}.${Number(info?.changes)}`
    if (known === revision && info?.cursor === after) {
      return null
    }
    const sources = allMergeSources(this.db)
    const projects = this.db.prepare('SELECT id,name FROM projects ORDER BY rowid').all()
    const workspaces = this.db
      .prepare(
        `SELECT id,kind,projectId,name,CASE WHEN kind='folder' THEN path ELSE '' END AS path FROM workspaces ORDER BY rowid`
      )
      .all()
    const sessions = this.db
      .prepare(`SELECT ${publicColumns} FROM sessions ORDER BY rowid`)
      .all()
      .map((session) => ({
        ...session,
        editApproval: session.approvalKind === 'edit',
        hasThread: !!session.hasThread,
        canEdit: !!session.canEdit,
        sources: sources.get(String(session.id)) ?? []
      }))
    const events = this.db
      .prepare(
        'SELECT sequence,sessionId,runId,type,text FROM events WHERE sequence>? ORDER BY sequence LIMIT 65'
      )
      .all(after)
    return snapshotSchema.parse({
      revision,
      hostId: this.hostId,
      hostName: hostname(),
      projects,
      workspaces,
      sessions,
      hasMore: events.length > 64,
      events: events.slice(0, 64)
    })
  }

  open(path: string, projectId?: string): string {
    return this.transaction(() => {
      const existing = this.db
        .prepare(
          'SELECT s.id,w.kind,w.projectId FROM sessions s JOIN workspaces w ON s.workspaceId=w.id WHERE w.path=? ORDER BY s.rowid LIMIT 1'
        )
        .get(path)
      if (existing) {
        if (existing.kind !== 'folder' || (projectId && existing.projectId !== projectId)) {
          throw new Error('该目录已用于其他项目或聊天')
        }
        return String(existing.id)
      }
      const workspaceId = randomUUID()
      const name = basename(path) || path
      if (!projectId) {
        this.db.prepare('INSERT INTO projects VALUES (?,?)').run(workspaceId, name)
      } else if (!this.db.prepare('SELECT 1 FROM projects WHERE id=?').get(projectId)) {
        throw new Error('项目不存在')
      }
      this.db
        .prepare('INSERT INTO workspaces(id,path,name,projectId) VALUES (?,?,?,?)')
        .run(workspaceId, path, name, projectId ?? workspaceId)
      return this.create(workspaceId, randomUUID())
    })
  }

  projectRoot(id: string, target?: string) {
    if (!this.db.prepare('SELECT 1 FROM projects WHERE id=?').get(id)) {
      throw new Error('项目不存在')
    }
    if (target && this.db.prepare('SELECT 1 FROM workspaces WHERE path=?').get(target)) {
      throw new Error('路径已关联，请更换名称')
    }
    return this.fileRoot(id)
  }

  fileRoot(workspaceId: string) {
    const row = this.db
      .prepare("SELECT path FROM workspaces WHERE kind='folder' AND id=?")
      .get(workspaceId)
    if (!row) {
      throw new Error('未找到项目工作树')
    }
    return String(row.path)
  }

  chat(id: string, path: string) {
    return this.transaction(() => {
      const existing = this.db
        .prepare("SELECT id FROM workspaces WHERE id=? AND kind='chat' AND path=?")
        .get(id, path)
      if (!existing) {
        this.db
          .prepare("INSERT INTO workspaces(id,path,name,kind) VALUES (?,?,'Chats','chat')")
          .run(id, path)
        this.db
          .prepare("INSERT INTO sessions(id,workspaceId,title,status) VALUES (?,?,'新聊天','idle')")
          .run(id, id)
      }
      return id
    })
  }

  merge(input: MergeInput, id: string) {
    return this.transaction(() => {
      const result = createMerge(this.db, input, id)
      this.db.prepare('UPDATE sessions SET customTitle=1 WHERE id=?').run(result)
      return result
    })
  }

  rename(entity: Entity, id: string, title: string) {
    const statement = {
      project: 'UPDATE projects SET name=? WHERE id=?',
      workspace: "UPDATE workspaces SET name=? WHERE id=? AND kind='folder'",
      session: 'UPDATE sessions SET title=?,customTitle=1 WHERE id=?'
    }[entity]
    if (!this.db.prepare(statement).run(title, id).changes) {
      throw new Error('未找到要重命名的项目、工作树或会话')
    }
  }

  create(workspaceId: string, id: string) {
    this.fileRoot(workspaceId)
    const existing = this.db.prepare('SELECT workspaceId FROM sessions WHERE id=?').get(id)
    if (existing) {
      if (
        existing.workspaceId !== workspaceId ||
        this.db.prepare('SELECT 1 FROM session_merges WHERE sessionId=?').get(id)
      ) {
        throw new Error('会话请求已用于其他工作树')
      }
      return id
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
          `SELECT s.status,s.threadId,s.editTools,w.path,w.kind FROM sessions s JOIN workspaces w ON s.workspaceId=w.id WHERE s.id=?`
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
          `UPDATE sessions SET status='running',title=CASE WHEN runId IS NULL AND customTitle=0 THEN ? ELSE title END,runId=? WHERE id=?`
        )
        .run([...prompt.split('\n')[0]].slice(0, 30).join(''), runId, sessionId)
      this.event(sessionId, runId, 'user', prompt)
      return {
        cwd: String(row.path),
        chat: row.kind === 'chat',
        canEdit: row.kind === 'folder' && (!row.threadId || !!row.editTools),
        context: row.threadId ? undefined : mergeContext(this.db, sessionId),
        threadId: typeof row.threadId === 'string' ? row.threadId : undefined
      }
    })
  }

  thread(sessionId: string, runId: string, id: string, editTools: boolean) {
    const changed = this.db
      .prepare(
        `UPDATE sessions SET editTools=CASE WHEN threadId IS NULL THEN ? ELSE editTools END,
        threadId=? WHERE id=? AND runId=? AND (threadId IS NULL OR threadId=?)`
      )
      .run(Number(editTools), id, sessionId, runId, id)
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

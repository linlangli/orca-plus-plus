import { SessionLinks } from './session-links'
import { codexBotId } from '../../protocol/bots'
import { randomUUID } from 'node:crypto'
import { transaction } from './transaction'
import { readSnapshot } from './snapshot'
import { readAttention } from './attention'
import { MessageQueue } from './message-queue'
import { basename } from 'node:path'
import { Database } from '../adapters/orca/runtime'
import type { Entity, EventType, Session, Snapshot } from '../../protocol'
import type { MergeInput } from '../../protocol/merge'
import { createMerge, mergeContext } from './merge'
import { databaseVersion, migrate } from './session-schema'
import { ChangeLog } from './change-log'
import { setArchived } from './workspace-archive'

export class Journal {
  readonly hostId: string
  readonly changes: ChangeLog
  readonly links: SessionLinks
  readonly queue: MessageQueue
  private boot = randomUUID()
  private readonly db: Database
  constructor(path: string) {
    const db = new Database(path)
    this.db = db
    this.links = new SessionLinks(db)
    this.queue = new MessageQueue(db)
    this.changes = new ChangeLog(db)
    try {
      const version = databaseVersion(db)
      db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL')
      this.hostId = transaction(this.db, () => {
        migrate(db, version)
        this.changes.recover()
        this.queue.recover()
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

  private capabilities = 0
  capabilitiesChanged() {
    this.capabilities++
  }
  snapshot(after: number, known?: string): Snapshot | null {
    return readSnapshot(
      this.db,
      this.hostId,
      this.boot,
      this.queue,
      after,
      known,
      this.capabilities
    )
  }
  attention() {
    return readAttention(this.db, this.hostId)
  }

  open(path: string, projectId?: string): string {
    return transaction(this.db, () => {
      const existing = this.db
        .prepare(
          'SELECT s.id,w.kind,w.projectId,w.archived FROM sessions s JOIN workspaces w ON s.workspaceId=w.id WHERE w.path=? ORDER BY s.rowid LIMIT 1'
        )
        .get(path)
      if (existing) {
        if (existing.archived) {
          throw new Error('该目录已归档，请从项目的「已归档工作树」恢复')
        }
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

  archive(workspaceId: string, archived: boolean) {
    return transaction(this.db, () => setArchived(this.db, workspaceId, archived))
  }

  projectRoot(id: string, target?: string) {
    const root = this.db
      .prepare("SELECT path FROM workspaces WHERE id=? AND id=projectId AND kind='folder'")
      .get(id)
    if (!root) {
      throw new Error('项目不存在')
    }
    if (target && this.db.prepare('SELECT 1 FROM workspaces WHERE path=?').get(target)) {
      throw new Error('路径已关联，请更换名称')
    }
    return String(root.path)
  }

  fileRoot(workspaceId: string) {
    const row = this.db
      .prepare("SELECT path FROM workspaces WHERE kind='folder' AND archived=0 AND id=?")
      .get(workspaceId)
    if (!row) {
      throw new Error('未找到项目工作树')
    }
    return String(row.path)
  }

  chat(id: string, path: string) {
    return transaction(this.db, () => {
      const existing = this.db
        .prepare("SELECT id FROM workspaces WHERE id=? AND kind='chat' AND path=?")
        .get(id, path)
      if (!existing) {
        const bot = id === codexBotId
        this.db
          .prepare("INSERT INTO workspaces(id,path,name,kind) VALUES (?,?,?,'chat')")
          .run(id, path, bot ? 'Bots' : 'Chats')
        this.db
          .prepare(
            "INSERT INTO sessions(id,workspaceId,title,status,customTitle) VALUES (?,?,?,'idle',?)"
          )
          .run(id, id, bot ? 'Codex' : '新聊天', bot ? 1 : 0)
      }
      return id
    })
  }

  deleteChat(id: string, runId: string | null) {
    transaction(this.db, () => {
      const row = this.db
        .prepare(`SELECT s.status,s.runId FROM sessions s JOIN workspaces w ON s.workspaceId=w.id
        WHERE s.id=? AND w.id=s.id AND w.kind='chat'`)
        .get(id)
      if (!row || row.runId !== runId) {
        throw new Error('聊天已变化，请重新确认')
      }
      if (
        ['running', 'stopping', 'approval'].includes(String(row.status)) ||
        this.db.prepare('SELECT 1 FROM message_queue WHERE sessionId=?').get(id)
      ) {
        throw new Error('请先结束任务并处理排队消息')
      }
      this.db
        .prepare('DELETE FROM supplements WHERE runId IN (SELECT id FROM runs WHERE sessionId=?)')
        .run(id)
      this.db.prepare('DELETE FROM queue_state WHERE sessionId=?').run(id)
      this.db.prepare('DELETE FROM session_merges WHERE sessionId=?').run(id)
      this.db.prepare('DELETE FROM events WHERE sessionId=?').run(id)
      this.db.prepare('DELETE FROM runs WHERE sessionId=?').run(id)
      if (id === codexBotId) {
        this.db
          .prepare(
            "UPDATE sessions SET threadId=NULL,runId=NULL,approvalId=NULL,status='idle' WHERE id=?"
          )
          .run(id)
      } else {
        this.db.prepare('DELETE FROM sessions WHERE id=?').run(id)
        this.db.prepare('DELETE FROM workspaces WHERE id=?').run(id)
      }
    })
    // SQLite may reuse the last event sequence after deletion.
    this.boot = randomUUID()
  }

  merge(input: MergeInput, id: string) {
    return transaction(this.db, () => {
      this.fileRoot(input.workspaceId)
      const result = createMerge(this.db, input, id)
      this.db.prepare('UPDATE sessions SET customTitle=1 WHERE id=?').run(result)
      return result
    })
  }

  rename(entity: Entity, id: string, title: string) {
    const statement = {
      project: 'UPDATE projects SET name=? WHERE id=?',
      workspace: "UPDATE workspaces SET name=? WHERE id=? AND kind='folder' AND archived=0",
      session:
        'UPDATE sessions SET title=?,customTitle=1 WHERE id=? AND workspaceId IN (SELECT id FROM workspaces WHERE archived=0)'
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

  begin(sessionId: string, runId: string, prompt: string, queueVersion?: number) {
    return transaction(this.db, () => {
      const previous = this.db.prepare('SELECT sessionId,prompt FROM runs WHERE id=?').get(runId)
      if (previous) {
        if (previous.sessionId !== sessionId || previous.prompt !== prompt) {
          throw new Error('请求标识已用于其他内容')
        }
        return null
      }
      const row = this.db
        .prepare(
          `SELECT s.status,s.threadId,s.editTools,w.path,w.kind FROM sessions s JOIN workspaces w ON s.workspaceId=w.id WHERE s.id=? AND w.archived=0`
        )
        .get(sessionId)
      if (!row) {
        throw new Error('未找到会话')
      }
      if (['running', 'approval', 'stopping'].includes(String(row.status))) {
        throw new Error('本会话已有任务正在执行')
      }
      this.queue.admit(sessionId, runId, queueVersion)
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
    transaction(this.db, () => {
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

import { z } from 'zod'
import type { Database } from '../adapters/orca/runtime'
import { existsSync, realpathSync, statSync } from 'node:fs'
import type { LibraryAction } from '../../protocol/library'
import { setArchived } from './workspace-archive'
import { transaction } from './transaction'

export function initLibrary(db: Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS archived_sessions(id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS removed_projects(id TEXT PRIMARY KEY REFERENCES projects(id),active TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS project_styles(id TEXT PRIMARY KEY REFERENCES projects(id),icon TEXT NOT NULL,tone TEXT NOT NULL)`)
}
export function organize(
  db: Database,
  id: string,
  action: Exclude<LibraryAction, { kind: 'deleteSession' }>
) {
  return transaction(db, () => {
    const root = db.prepare('SELECT path FROM workspaces WHERE id=? AND projectId=id').get(id)
    if (!root) {
      throw new Error('项目不存在')
    }
    const removed = db.prepare('SELECT active FROM removed_projects WHERE id=?').get(id)
    if (action.kind === 'restore') {
      if (!removed) {
        throw new Error('项目已恢复')
      }
      db.prepare('DELETE FROM removed_projects WHERE id=?').run(id)
      for (const key of z.array(z.uuid()).parse(JSON.parse(String(removed.active)))) {
        setArchived(db, key, false)
      }
      return null
    }
    if (removed) {
      throw new Error('请先恢复项目')
    }
    if (action.kind === 'style') {
      db.prepare('INSERT OR REPLACE INTO project_styles VALUES(?,?,?)').run(
        id,
        action.style.icon,
        action.style.tone
      )
    } else if (action.kind === 'sessions') {
      for (const key of new Set(action.ids)) {
        const row = db
          .prepare(
            `SELECT s.status,EXISTS(SELECT 1 FROM message_queue m WHERE m.sessionId=s.id) AS queued FROM sessions s JOIN workspaces w ON s.workspaceId=w.id WHERE s.id=? AND w.projectId=? AND w.archived=0`
          )
          .get(key, id)
        if (
          !row ||
          row.queued ||
          ['running', 'stopping', 'approval'].includes(String(row.status))
        ) {
          throw new Error('会话不可用或仍有任务，请处理后重试')
        }
        db.prepare(
          action.archive
            ? 'INSERT OR IGNORE INTO archived_sessions VALUES(?)'
            : 'DELETE FROM archived_sessions WHERE id=?'
        ).run(key)
      }
    } else {
      if (action.kind === 'remove') {
        const active = db
          .prepare('SELECT id FROM workspaces WHERE projectId=? AND archived=0')
          .all(id)
          .map((w) => String(w.id))
        for (const key of active) {
          setArchived(db, key, true)
        }
        db.prepare('INSERT INTO removed_projects VALUES(?,?)').run(id, JSON.stringify(active))
      } else {
        if (root.path !== action.previous) {
          throw new Error('原路径已发生变化，请重新打开')
        }
        const path = realpathSync.native(action.path)
        if (
          !statSync(path).isDirectory() ||
          db.prepare('SELECT 1 FROM workspaces WHERE path=?').get(path)
        ) {
          throw new Error('请选择未关联的项目目录')
        }
        if (
          existsSync(action.previous) &&
          db.prepare('SELECT 1 FROM sessions WHERE workspaceId=? AND runId IS NOT NULL').get(id)
        ) {
          throw new Error('该项目已有历史且原目录仍存在，请先移动目录，或将新目录关联为独立工作树')
        }
        const active = db.prepare('SELECT 1 FROM workspaces WHERE id=? AND archived=0').get(id)
        if (active) {
          setArchived(db, id, true)
        }
        db.prepare('UPDATE workspaces SET path=? WHERE id=?').run(path, id)
        if (active) {
          setArchived(db, id, false)
        }
      }
      db.prepare(
        'UPDATE project_preferences SET shareFiles=0,version=version+1 WHERE projectId=?'
      ).run(id)
    }
    return null
  })
}

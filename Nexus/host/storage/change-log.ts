import { transaction } from './transaction'
import type { Database } from '../adapters/orca/runtime'
import type { EditAction } from '../../protocol/edits'

export type FileImage = { text: string; mode: number; revision?: string } | null
export type TextChange = { path: string; before: FileImage; after: FileImage }
export function sameFile(a: FileImage, b: FileImage) {
  return a?.text === b?.text && a?.mode === b?.mode
}
export function operation({ before, after }: TextChange) {
  return !before ? 'create' : !after ? 'delete' : 'modify'
}
export const changeSchema = `
ALTER TABLE sessions ADD COLUMN editTools INTEGER NOT NULL DEFAULT 0;
CREATE TABLE file_edits(
  id INTEGER PRIMARY KEY,runId TEXT NOT NULL REFERENCES runs(id),
  path TEXT NOT NULL,beforeText TEXT NOT NULL,afterText TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('apply','undo','redo')),
  recorded INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX run_files ON file_edits(runId,id);
CREATE INDEX file_writers ON file_edits(path,id);
CREATE INDEX pending_edits ON file_edits(recorded) WHERE recorded=0;
CREATE TRIGGER publish_edit AFTER UPDATE OF recorded ON file_edits WHEN NEW.recorded=1 AND OLD.recorded=0
BEGIN
  INSERT INTO events(sessionId,runId,type,text)
    SELECT sessionId,id,'change',
    (CASE NEW.action WHEN 'apply' THEN '已修改' WHEN 'undo' THEN '已撤销' ELSE '已重新应用' END) || ' · ' || NEW.path
    FROM runs WHERE id=NEW.runId;
END;
PRAGMA user_version=3;
`

export const fileStateSchema = `
ALTER TABLE file_edits ADD COLUMN beforeMode INTEGER;
ALTER TABLE file_edits ADD COLUMN afterMode INTEGER;
ALTER TABLE file_edits ADD COLUMN afterRevision TEXT;
DROP TRIGGER publish_edit;
CREATE TRIGGER publish_edit AFTER UPDATE OF recorded ON file_edits WHEN NEW.recorded=1 AND OLD.recorded=0
BEGIN
  INSERT INTO events(sessionId,runId,type,text)
    SELECT sessionId,id,'change',
    (CASE NEW.action WHEN 'undo' THEN '已撤销' WHEN 'redo' THEN '已重新应用'
      ELSE CASE WHEN NEW.beforeMode=-1 THEN '已新增' WHEN NEW.afterMode=-1 THEN '已删除' ELSE '已修改' END END)
    || ' · ' || NEW.path FROM runs WHERE id=NEW.runId;
END;
`

// Missing mode denotes a v3 text edit. Only -1 means the path did not exist.
function image(text: unknown, mode: unknown, revision?: unknown): FileImage {
  if (mode === -1) {
    return null
  }
  return {
    text: String(text),
    mode: Number(mode ?? 0),
    revision: typeof revision === 'string' ? revision : undefined
  }
}

export class ChangeLog {
  constructor(private readonly db: Database) {}
  recover() {
    this.db.exec(`INSERT INTO events(sessionId,runId,type,text)
      SELECT r.sessionId,r.id,'notice','主机中断时文件保存结果未知，请手动核对 · ' || f.path
      FROM file_edits f JOIN runs r ON r.id=f.runId WHERE f.recorded=0;
      UPDATE file_edits SET recorded=-1 WHERE recorded=0`)
  }
  run(runId: string) {
    const row = this.db
      .prepare(
        `SELECT w.path,w.id,s.id AS sessionId,s.runId AS latest,s.status FROM runs r JOIN sessions s ON r.sessionId=s.id JOIN workspaces w ON w.id=s.workspaceId WHERE r.id=? AND (w.kind='folder' OR (w.kind='chat' AND w.id=s.id)) AND w.archived=0`
      )
      .get(runId)
    if (!row) {
      throw new Error('找不到本机会话任务')
    }
    const active =
      row.latest === runId && ['running', 'stopping', 'approval'].includes(String(row.status))
    return {
      root: String(row.path),
      workspaceId: String(row.id),
      sessionId: String(row.sessionId),
      active
    }
  }
  writer(workspaceId: string, path: string) {
    const row = this.db
      .prepare(
        `SELECT s.id AS sessionId,s.title,f.* FROM file_edits f JOIN runs r ON f.runId=r.id JOIN sessions s ON r.sessionId=s.id WHERE f.path=? AND s.workspaceId=? ORDER BY f.id DESC LIMIT 1`
      )
      .get(path, workspaceId)
    return row && row.recorded === 1 && row.action === 'apply'
      ? {
          revision: Number(row.id),
          sessionId: String(row.sessionId),
          title: String(row.title),
          after: image(row.afterText, row.afterMode, row.afterRevision),
          before: image(row.beforeText, row.beforeMode)
        }
      : undefined
  }
  history(runId: string) {
    const files = new Map<string, TextChange[]>()
    const rows = this.db
      .prepare(`SELECT * FROM file_edits WHERE runId=? ORDER BY id DESC`)
      .iterate(runId)
    const actions = new Map<string, string>()
    let lastId = 0
    for (const row of rows) {
      if (row.recorded !== 1) {
        throw new Error('本轮有文件写入结果未确认，请先人工核对磁盘内容')
      }
      lastId ||= Number(row.id)
      const path = String(row.path)
      const previous = actions.get(path)
      if (previous && previous !== 'apply') {
        continue
      }
      actions.set(path, String(row.action))
      const list = files.get(path) ?? []
      list.push({
        path,
        before: image(row.afterText, row.afterMode, row.afterRevision),
        after: image(row.beforeText, row.beforeMode)
      })
      files.set(path, list)
    }
    for (const [path, list] of files) {
      const oldest = list.at(-1)
      if (
        list.length > 1 &&
        oldest &&
        sameFile(list[0].before, oldest.after) &&
        list.every((step, i) => i === 0 || sameFile(list[i - 1].after, step.before))
      ) {
        files.delete(path)
        actions.delete(path)
      }
    }
    const action = Array.from(actions.values()).every((a) => a === 'undo') ? 'redo' : 'undo'
    for (const [path, step] of actions) {
      if (action === 'undo' && step === 'undo') {
        files.delete(path)
      }
    }
    return { files, action, lastId } as const
  }
  recordExternal(runId: string, change: TextChange) {
    transaction(this.db, () => {
      if (!this.run(runId).active) {
        throw new Error('文件修改所属的任务已结束')
      }
      this.finish(this.prepare(runId, 'apply', change), change.after?.revision)
    })
  }
  prepare(runId: string, action: EditAction, change: TextChange) {
    const result = this.db
      .prepare(
        `INSERT INTO file_edits(runId,path,beforeText,afterText,action,beforeMode,afterMode) VALUES(?,?,?,?,?,?,?)`
      )
      .run(
        runId,
        change.path,
        change.before?.text ?? '',
        change.after?.text ?? '',
        action,
        change.before?.mode ?? -1,
        change.after?.mode ?? -1
      )
    return Number(result.lastInsertRowid)
  }
  finish(id: number, revision?: string) {
    this.db
      .prepare('UPDATE file_edits SET recorded=1,afterRevision=? WHERE id=?')
      .run(revision ?? null, id)
  }
}

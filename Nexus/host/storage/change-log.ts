import type { Database } from '../adapters/orca/runtime'
import type { EditAction } from '../../protocol/edits'

export type TextChange = { path: string; before: string; after: string }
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
        `SELECT w.path,w.id,s.id AS sessionId,s.runId AS latest,s.status FROM runs r JOIN sessions s ON r.sessionId=s.id JOIN workspaces w ON w.id=s.workspaceId WHERE r.id=? AND w.kind='folder'`
      )
      .get(runId)
    if (!row) {
      throw new Error('找不到本机项目任务')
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
    return row && row.recorded === 1
      ? {
          revision: Number(row.id),
          sessionId: String(row.sessionId),
          title: String(row.title),
          text: String(row.afterText),
          before: String(row.beforeText)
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
      list.push({ path, before: String(row.afterText), after: String(row.beforeText) })
      files.set(path, list)
    }
    const action = Array.from(actions.values()).every((a) => a === 'undo') ? 'redo' : 'undo'
    for (const [path, step] of actions) {
      if (action === 'undo' && step === 'undo') {
        files.delete(path)
      }
    }
    return { files, action, lastId } as const
  }
  prepare(runId: string, action: EditAction, change: TextChange) {
    const result = this.db
      .prepare(`INSERT INTO file_edits(runId,path,beforeText,afterText,action) VALUES(?,?,?,?,?)`)
      .run(runId, change.path, change.before, change.after, action)
    return Number(result.lastInsertRowid)
  }
  finish(id: number) {
    this.db.prepare('UPDATE file_edits SET recorded=1 WHERE id=?').run(id)
  }
}

import type { Database } from '../adapters/orca/runtime'

export function archivedWorktrees(db: Database) {
  return db
    .prepare(`SELECT w.id,w.projectId,w.name,w.path,COUNT(*) AS count
    FROM workspaces w JOIN sessions s ON w.id=s.workspaceId
    WHERE w.archived=1 AND w.projectId NOT IN (SELECT id FROM removed_projects) AND w.kind='folder' GROUP BY w.id ORDER BY w.rowid`)
    .all()
}

export function setArchived(db: Database, id: string, archived: boolean) {
  const workspace = db
    .prepare(
      "SELECT archived FROM workspaces WHERE id=? AND kind='folder' AND projectId NOT IN (SELECT id FROM removed_projects)"
    )
    .get(id)
  if (!workspace) {
    throw new Error('未找到项目工作树')
  }
  if (
    archived &&
    db
      .prepare(
        'SELECT 1 FROM message_queue m JOIN sessions s ON s.id=m.sessionId WHERE s.workspaceId=? LIMIT 1'
      )
      .get(id)
  ) {
    throw new Error('工作树中还有排队消息，请先处理队列')
  }
  if (
    db
      .prepare(`SELECT 1 FROM sessions WHERE workspaceId=?
    AND status IN ('running','approval','stopping') LIMIT 1`)
      .get(id)
  ) {
    throw new Error('工作树中仍有任务，请先处理审批或等待任务结束')
  }
  if (Boolean(workspace.archived) !== archived) {
    db.prepare('UPDATE workspaces SET archived=? WHERE id=?').run(Number(archived), id)
  }
  if (archived) {
    return null
  }
  const session = db
    .prepare(`SELECT s.id FROM sessions s WHERE workspaceId=? AND s.id NOT IN (SELECT id FROM archived_sessions)
    ORDER BY (SELECT MAX(sequence) FROM events WHERE sessionId=s.id) DESC,s.rowid LIMIT 1`)
    .get(id)
  if (!session) {
    return null
  }
  return String(session.id)
}

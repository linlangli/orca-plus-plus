import { hostname } from 'node:os'
import type { Database } from '../adapters/orca/runtime'
import { snapshotSchema, type Snapshot } from '../../protocol'
import { allMergeSources } from './merge'
import { archivedWorktrees } from './workspace-archive'
import { publicColumns } from './session-schema'
import { emptyQueue, type MessageQueue } from './message-queue'
export function readSnapshot(
  db: Database,
  hostId: string,
  boot: string,
  queue: MessageQueue,
  after: number,
  known?: string,
  capabilities = 0
): Snapshot | null {
  const info = db
    .prepare('SELECT total_changes() AS changes, COALESCE(MAX(sequence),0) AS cursor FROM events')
    .get()
  const revision = `${boot}.${Number(info?.changes)}.${capabilities}`
  if (known === revision && info?.cursor === after) {
    return null
  }
  const queues = queue.views()
  const sources = allMergeSources(db)
  const projects = db
    .prepare(
      'SELECT projects.id,name,icon,tone,(SELECT shareFiles FROM project_preferences WHERE projectId=projects.id) AS shareFiles FROM projects LEFT JOIN project_styles USING(id) WHERE projects.id NOT IN (SELECT id FROM removed_projects) ORDER BY projects.rowid'
    )
    .all()
    .map(({ id, name, shareFiles, icon, tone }) => ({
      id,
      name,
      style: icon ? { icon, tone } : undefined,
      sharedFiles: shareFiles ? true : undefined
    }))
  const workspaces = db
    .prepare(
      `SELECT id,kind,projectId,name,CASE WHEN kind='folder' THEN path ELSE '' END AS path FROM workspaces WHERE archived=0 ORDER BY rowid`
    )
    .all()
  const sessions = db
    .prepare(
      `SELECT ${publicColumns},EXISTS(SELECT 1 FROM session_merges WHERE sessionId=sessions.id AND request='{}') AS hasCarry,(SELECT name FROM branch_roles WHERE sessionId=sessions.id) AS roleName,(SELECT avatar FROM custom_bots WHERE id=sessions.id) AS botAvatar,(SELECT disabled FROM bot_preferences WHERE id=sessions.id) AS botDisabled FROM sessions WHERE id NOT IN (SELECT id FROM archived_sessions) AND workspaceId IN (SELECT id FROM workspaces WHERE archived=0) ORDER BY rowid`
    )
    .all()
    .map((session) => ({
      ...session,
      hasCarry: session.hasCarry ? true : undefined,
      roleName: session.roleName ?? undefined,
      botDisabled: session.botDisabled ? true : undefined,
      botAvatar: session.botAvatar ?? undefined,
      queue: queues.get(String(session.id)) ?? emptyQueue,
      editApproval: session.approvalKind === 'edit',
      hasThread: !!session.hasThread,
      canEdit: !!session.canEdit,
      sources: sources.get(String(session.id)) ?? []
    }))
  const page = db
    .prepare(
      'SELECT sequence,sessionId,runId,type,text,toolStep,toolPhase FROM events WHERE sequence>? ORDER BY sequence LIMIT 513'
    )
    .iterate(after)
  const events = []
  let size = 0
  let hasMore = false
  for (const event of page) {
    const length = typeof event.text === 'string' ? event.text.length : 0
    if (events.length >= 512 || (events.length && size + length > 128 * 1024)) {
      hasMore = true
      break
    }
    events.push(event)
    size += length
  }
  return snapshotSchema.parse({
    revision,
    eventCursor: info?.cursor,
    hostId: hostId,
    hostName: hostname(),
    projects,
    workspaces,
    removedProjects: db
      .prepare('SELECT id,name FROM projects JOIN removed_projects USING(id)')
      .all(),
    archivedSessions: db
      .prepare(
        'SELECT s.id,title,workspaceId FROM sessions s JOIN archived_sessions USING(id) JOIN workspaces w ON w.id=s.workspaceId WHERE w.archived=0'
      )
      .all(),
    archived: archivedWorktrees(db),
    sessions,
    hasMore,
    events
  })
}

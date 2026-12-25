import { hostname } from 'node:os'
import { attentionSchema, type Attention } from '../../protocol/attention'
import type { Database } from '../adapters/orca/runtime'

export function readAttention(db: Database, hostId: string): Attention {
  const items = db
    .prepare(`
    WITH tasks AS (
      SELECT s.id AS sessionId, s.runId, s.title,
        CASE WHEN w.kind='chat' THEN 'Chats'
          WHEN w.id=w.projectId AND p.name=w.name THEN p.name
          ELSE p.name || ' / ' || w.name END AS scope,
        CASE WHEN s.status!='approval' AND q.paused IS NOT NULL
            AND EXISTS (SELECT 1 FROM message_queue m WHERE m.sessionId=s.id)
          THEN 'paused' ELSE s.status END AS status
      FROM sessions s JOIN workspaces w ON w.id=s.workspaceId
        LEFT JOIN projects p ON w.projectId=p.id
        LEFT JOIN queue_state q ON s.id=q.sessionId
      WHERE w.archived=0 AND s.id NOT IN (SELECT id FROM archived_sessions) AND s.runId IS NOT NULL
    )
    SELECT * FROM tasks WHERE status NOT IN ('idle','stopped')
    UNION ALL
    SELECT * FROM (
      SELECT * FROM tasks WHERE status IN ('idle','stopped')
      ORDER BY (SELECT MAX(sequence) FROM events WHERE sessionId=tasks.sessionId) DESC LIMIT 3
    )`)
    .all()
  return attentionSchema.parse({ hostId, hostName: hostname(), items })
}

import type { Database } from '../adapters/orca/runtime'
import type { TokenQuery } from '../../protocol/token-report'

const sources = `FROM token_spend t
  JOIN runs r ON r.id=t.runId JOIN sessions s ON s.id=r.sessionId
  JOIN workspaces w ON w.id=s.workspaceId LEFT JOIN projects p ON p.id=w.projectId`
const range = 'WHERE t.at>=? AND t.at<? AND (? IS NULL OR t.profile=?)'

export function tokenHistory(
  db: Database,
  { starts, end, profile, bucket, limit, breakdown }: TokenQuery
) {
  const account = profile ?? null
  const totals = db.prepare(
    `SELECT COALESCE(SUM(input),0) AS input,COALESCE(SUM(output),0) AS output,COUNT(*) AS count FROM token_spend t ${range}`
  )
  const bars = starts.map((at, i) => totals.get(at, starts[i + 1] ?? end, account, account))
  const start = starts[bucket] ?? starts[0]
  const until = bucket < 0 ? end : (starts[bucket + 1] ?? end)
  const args = [start, until, account, account] as const
  const rows = db
    .prepare(`SELECT t.*,s.title,p.name AS project ${sources} ${range}
   ORDER BY t.at DESC,t.rowid DESC LIMIT ?`)
    .all(...args, limit)
  const profiles = db
    .prepare('SELECT DISTINCT profile FROM token_spend WHERE at>=? AND at<?')
    .all(end - 31 * 86400000, end)
    .map((r) => r.profile)
  const group = (column: 't.profile' | 't.model' | 'p.name') =>
    breakdown
      ? db
          .prepare(
            `SELECT ${column} AS key,SUM(t.input+t.output) AS total ${sources} ${range} GROUP BY ${column} ORDER BY total DESC, key`
          )
          .all(...args)
      : []
  return {
    bars,
    rows,
    profiles,
    groups: { profile: group('t.profile'), model: group('t.model'), project: group('p.name') }
  }
}

import type { Database } from '../adapters/orca/runtime'
import { mergeInput, type MergeInput, type MergeSource } from '../../protocol/merge'
import { inheritedMessages, planMerge, roles } from '../../protocol/merge-history'

export const mergeSchema = `
 CREATE TABLE session_merges(
   sessionId TEXT PRIMARY KEY REFERENCES sessions(id), request TEXT NOT NULL,
   summary INTEGER NOT NULL, context TEXT NOT NULL
 );
 CREATE TABLE merge_sources(
   sessionId TEXT NOT NULL REFERENCES session_merges(sessionId), position INTEGER NOT NULL,
   sourceId TEXT NOT NULL REFERENCES sessions(id), title TEXT NOT NULL,
   sequence INTEGER NOT NULL REFERENCES events(sequence),
   PRIMARY KEY(sessionId,sourceId)
 );
`

const sources = `SELECT sessionId,sourceId AS id,title,sequence,summary FROM merge_sources
    JOIN session_merges USING(sessionId)`
function decode(row: Record<string, unknown>): MergeSource {
  return {
    id: String(row.id),
    title: String(row.title),
    sequence: Number(row.sequence),
    summary: Boolean(row.summary)
  }
}
function mergeSources(db: Database, sessionId: string): MergeSource[] {
  return db.prepare(`${sources} WHERE sessionId=? ORDER BY position`).all(sessionId).map(decode)
}

export function allMergeSources(db: Database) {
  const result = new Map<string, MergeSource[]>()
  for (const row of db.prepare(`${sources} ORDER BY sessionId,position`).iterate()) {
    const id = String(row.sessionId)
    const list = result.get(id) ?? []
    list.push(decode(row))
    result.set(id, list)
  }
  return result
}

export function mergeContext(db: Database, sessionId: string): string | undefined {
  const row = db.prepare('SELECT context FROM session_merges WHERE sessionId=?').get(sessionId)
  return typeof row?.context === 'string' ? row.context : undefined
}

function isEntryType(value: unknown): value is keyof typeof roles {
  return typeof value === 'string' && Object.hasOwn(roles, value)
}

function* history(db: Database, workspaceId: string, source: MergeSource) {
  const branch = db
    .prepare("SELECT context FROM session_merges WHERE sessionId=? AND request='{}'")
    .get(source.id)
  if (typeof branch?.context === 'string') {
    yield* inheritedMessages(branch.context)
  }
  const rows = db
    .prepare(`
    SELECT e.sequence,e.type,e.text FROM events e JOIN sessions s ON e.sessionId=s.id
    WHERE s.workspaceId=? AND s.id=? AND e.sequence<=? ORDER BY e.sequence
  `)
    .iterate(workspaceId, source.id, source.sequence)
  let reached = false
  for (const { sequence, type, text } of rows) {
    if (!isEntryType(type) || typeof text !== 'string') {
      throw new Error('来源记录不可读取，请重新选择会话')
    }
    reached = sequence === source.sequence && (type === 'done' || type === 'error')
    yield { sequence: Number(sequence), type, text }
  }
  if (!reached) {
    throw new Error('来源截点无效，请选择同一工作树内已结束的轮次')
  }
}

export function createMerge(db: Database, input: MergeInput, operationId: string): string {
  const request = mergeInput.parse(input)
  const encoded = JSON.stringify(request)
  const prior = db.prepare('SELECT request FROM session_merges WHERE sessionId=?').get(operationId)
  if (prior) {
    if (prior.request !== encoded) {
      throw new Error('请求标识已用于其他合并')
    }
    return operationId
  }
  if (db.prepare('SELECT 1 FROM sessions WHERE id=?').get(operationId)) {
    throw new Error('请求标识已用于其他会话')
  }
  const { workspaceId, title, mode } = request
  const lookup = db.prepare(`
    SELECT s.title,e.type FROM sessions s JOIN workspaces w ON s.workspaceId=w.id
    LEFT JOIN events e ON e.sessionId=s.id AND e.sequence=?
    WHERE s.id=? AND w.id=? AND w.kind='folder'
  `)
  const sources = request.sources.map((source) => {
    const row = lookup.get(source.sequence, source.id, workspaceId)
    if (!row) {
      throw new Error('只能合并当前主机同一工作树内的项目会话')
    }
    if (
      (row.type !== 'done' && row.type !== 'error') ||
      (source.title !== undefined && row.title !== source.title)
    ) {
      throw new Error('来源名称已更改或截点无效，请重新打开预览')
    }
    return { id: source.id, title: String(row.title), sequence: source.sequence }
  })
  const plan = planMerge(
    mode,
    sources,
    (id) => mergeSources(db, id),
    (source) => history(db, workspaceId, source)
  )
  db.prepare("INSERT INTO sessions(id,workspaceId,title,status) VALUES (?,?,?,'idle')").run(
    operationId,
    workspaceId,
    title
  )
  db.prepare('INSERT INTO session_merges(sessionId,request,summary,context) VALUES (?,?,?,?)').run(
    operationId,
    encoded,
    Number(mode === 'summary' || plan.overflow),
    plan.context
  )
  const add = db.prepare(
    'INSERT INTO merge_sources(sessionId,position,sourceId,title,sequence) VALUES (?,?,?,?,?)'
  )
  sources.forEach((source, position) => {
    add.run(operationId, position, source.id, source.title, source.sequence)
  })
  return operationId
}

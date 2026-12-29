import { existsSync, lstatSync } from 'node:fs'
import { conversationThreadSchema, modelThreadSchema } from './conversation-threads'
import { randomUUID } from 'node:crypto'
import { Database } from '../adapters/orca/runtime'
import { mergeSchema } from './merge'
import { changeSchema, fileStateSchema } from './change-log'

const queueSchema = `
 CREATE TABLE queue_state(sessionId TEXT PRIMARY KEY REFERENCES sessions(id),version INTEGER NOT NULL,paused TEXT);
 CREATE TABLE message_queue(id TEXT PRIMARY KEY,sessionId TEXT NOT NULL REFERENCES queue_state(sessionId),
   prompt TEXT NOT NULL,refs TEXT NOT NULL,device TEXT,account TEXT NOT NULL);
 CREATE INDEX messages_by_session ON message_queue(sessionId);
 CREATE TABLE supplements(id TEXT PRIMARY KEY,runId TEXT NOT NULL REFERENCES runs(id),body TEXT NOT NULL);
 PRAGMA user_version=5;
`

export const schema = `
 CREATE TABLE identity(hostId TEXT PRIMARY KEY);
 CREATE TABLE workspaces(id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE, name TEXT NOT NULL);
 CREATE TABLE sessions(id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id),
   title TEXT NOT NULL, status TEXT NOT NULL, runId TEXT, approvalId TEXT UNIQUE, threadId TEXT UNIQUE);
 CREATE TABLE runs(id TEXT PRIMARY KEY, sessionId TEXT NOT NULL REFERENCES sessions(id), prompt TEXT NOT NULL);
 CREATE TABLE events(sequence INTEGER PRIMARY KEY, sessionId TEXT NOT NULL REFERENCES sessions(id),
   runId TEXT NOT NULL REFERENCES runs(id), type TEXT NOT NULL, text TEXT NOT NULL);
 PRAGMA user_version=1;
`
export const workspaceSchema = `
 CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL);
 ALTER TABLE workspaces ADD COLUMN kind TEXT NOT NULL DEFAULT 'folder' CHECK(kind IN ('chat','folder'));
 ALTER TABLE workspaces ADD COLUMN projectId TEXT REFERENCES projects(id);
 INSERT INTO projects SELECT id,name FROM workspaces ORDER BY rowid;
 UPDATE workspaces SET projectId=id;
 ALTER TABLE sessions ADD COLUMN customTitle INTEGER NOT NULL DEFAULT 0;
 CREATE INDEX session_events ON events(sessionId,sequence);
 CREATE INDEX run_events ON events(runId,type,sequence);
 ${mergeSchema}
 PRAGMA user_version=2;
`

export function databaseVersion(db: Database) {
  const version = db.pragma('user_version', { simple: true })
  if (typeof version !== 'number' || version < 0 || version > 11) {
    throw new Error('数据库版本不兼容，请升级 Nexus')
  }
  return version
}

export function migrate(db: Database, version: number) {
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
  if (version < 4) {
    db.exec(fileStateSchema)
    db.exec(`ALTER TABLE workspaces ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1));
      CREATE INDEX sessions_by_workspace ON sessions(workspaceId);
      PRAGMA user_version=4;`)
  }
  if (version < 5) {
    db.exec(queueSchema)
  }
  if (version < 6) {
    // Older hosts would resume the last successful thread on the newly selected account.
    db.exec(conversationThreadSchema)
  }
  if (version < 7) {
    db.exec(`ALTER TABLE conversation_threads ADD COLUMN model TEXT;
      ALTER TABLE conversation_threads ADD COLUMN usedTokens INTEGER;
      ALTER TABLE conversation_threads ADD COLUMN windowTokens INTEGER;
      CREATE INDEX IF NOT EXISTS conversation_steer ON events(sessionId,sequence) WHERE type='steer';
      CREATE INDEX IF NOT EXISTS conversation_plans ON events(sessionId,sequence) WHERE type='tool' AND substr(text,1,5)='执行计划'||char(10);
      PRAGMA user_version=7;`)
  }
  if (version < 8) {
    db.exec(`ALTER TABLE events ADD COLUMN toolStep INTEGER;
      ALTER TABLE events ADD COLUMN toolPhase TEXT;
      PRAGMA user_version=8;`)
  }
  if (version < 9) {
    db.exec(`ALTER TABLE message_queue ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
      UPDATE message_queue SET position=rowid;
      PRAGMA user_version=9;`)
  }
  if (version < 10) {
    db.exec(`ALTER TABLE conversation_threads ADD COLUMN toolScope TEXT;
      PRAGMA user_version=10;`)
  }
  if (version < 11) {
    db.exec(modelThreadSchema)
  }
}

export const publicColumns = `id,workspaceId,title,status,runId,approvalId,
 threadId IS NOT NULL AS hasThread,
 (threadId IS NULL OR editTools=1) AND EXISTS
 (SELECT 1 FROM workspaces w WHERE w.id=sessions.workspaceId AND w.kind='folder') AS canEdit,
 CASE WHEN approvalId IS NOT NULL THEN
 (SELECT type FROM events WHERE events.runId=sessions.runId AND type IN ('edit','approval')
 ORDER BY sequence DESC LIMIT 1) END AS approvalKind,
 CASE WHEN approvalId IS NOT NULL THEN
 (SELECT text FROM events WHERE events.runId=sessions.runId AND type IN ('edit','approval')
 ORDER BY sequence DESC LIMIT 1) END AS approvalText`

export function openJournal(path: string) {
  if (existsSync(path) && !lstatSync(path).isFile()) {
    throw new Error('无效数据库路径')
  }
  return new Database(path)
}

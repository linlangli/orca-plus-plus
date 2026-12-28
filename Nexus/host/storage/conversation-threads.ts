import type { ContextReport } from '../../protocol/routing'
import type { Database } from '../adapters/orca/runtime'
import { tokens } from '../../core/shared/native-chat/transcript/agent-session-handoff-context'
import { handoff, historyPrompt } from './thread-handoff'

export type Destination = { profile: string; agent: string; model?: string }
export type Thread = Destination & {
  id: string
  editTools: boolean
  toolScope?: string
  usage?: ContextReport
}

const threadIndexes = `CREATE INDEX IF NOT EXISTS conversation_pending ON conversation_threads(pending) WHERE pending IS NOT NULL;
      CREATE INDEX IF NOT EXISTS conversation_requests ON events(sessionId,sequence) WHERE type='user';
      CREATE INDEX IF NOT EXISTS conversation_tools ON events(sessionId,sequence) WHERE type='tool';
      CREATE INDEX IF NOT EXISTS conversation_changes ON events(sessionId,sequence) WHERE type='change';
      CREATE TRIGGER IF NOT EXISTS clear_native_thread AFTER DELETE ON conversation_threads BEGIN
        UPDATE sessions SET threadId=NULL,editTools=0 WHERE id=OLD.sessionId AND threadId=OLD.threadId;
      END;`

export const modelThreadSchema = `CREATE TABLE model_threads(
 sessionId TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
 profile TEXT NOT NULL,agent TEXT NOT NULL,model TEXT NOT NULL DEFAULT '',
 threadId TEXT NOT NULL UNIQUE,editTools INTEGER NOT NULL,
 through INTEGER NOT NULL REFERENCES events(sequence) ON DELETE CASCADE,
 pending TEXT REFERENCES runs(id) ON DELETE CASCADE,usedTokens INTEGER, windowTokens INTEGER, toolScope TEXT,
 PRIMARY KEY(sessionId,profile,agent,model));
 INSERT INTO model_threads SELECT sessionId,profile,agent,COALESCE(model,''),threadId,editTools,through,pending,usedTokens,windowTokens,toolScope FROM conversation_threads;
 DROP TABLE conversation_threads;
 ALTER TABLE model_threads RENAME TO conversation_threads;
 ${threadIndexes}
 PRAGMA user_version=11;`

export const conversationThreadSchema = `CREATE TABLE IF NOT EXISTS conversation_threads(
      sessionId TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      profile TEXT NOT NULL, agent TEXT NOT NULL, threadId TEXT NOT NULL UNIQUE,
      editTools INTEGER NOT NULL, through INTEGER NOT NULL REFERENCES events(sequence) ON DELETE CASCADE,
      pending TEXT REFERENCES runs(id) ON DELETE CASCADE,
      PRIMARY KEY(sessionId,profile,agent));
      ${threadIndexes}
      PRAGMA user_version=6;`

export class ConversationThreads {
  constructor(private readonly db: Database) {}

  record(runId: string, route: Destination, input: number, output: number) {
    if (![input, output].every((n) => Number.isSafeInteger(n) && n >= 0) || (!input && !output)) {
      return
    }
    this.db
      .prepare(`INSERT INTO token_spend(runId,profile,agent,model,at,input,output)
      VALUES(?,?,?,?,?,?,?) ON CONFLICT(runId) DO UPDATE SET
      at=excluded.at,input=excluded.input,output=excluded.output`)
      .run(runId, route.profile, route.agent, route.model ?? route.agent, Date.now(), input, output)
  }

  history() {
    return this.db
      .prepare(`SELECT t.*,s.title,p.name AS project FROM token_spend t
      JOIN runs r ON r.id=t.runId JOIN sessions s ON s.id=r.sessionId
      JOIN workspaces w ON w.id=s.workspaceId LEFT JOIN projects p ON p.id=w.projectId
      WHERE t.at>=? ORDER BY t.at DESC LIMIT 2001`)
      .all(Date.now() - 31 * 86400000)
  }

  recover() {
    this.db.exec(`CREATE TABLE IF NOT EXISTS token_spend(
      runId TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,profile TEXT NOT NULL,
      agent TEXT NOT NULL, model TEXT NOT NULL,at INTEGER NOT NULL,input INTEGER NOT NULL,output INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS token_spend_time ON token_spend(at);`)
    this.db.exec('DELETE FROM conversation_threads WHERE pending IS NOT NULL')
  }

  // Adopt a pre-upgrade thread before the first route change, while its owner is still known.
  adopt(session: string, { profile, agent, model }: Destination) {
    this.db
      .prepare(`INSERT INTO conversation_threads(sessionId,profile,agent,model,threadId,editTools,through)
      SELECT id,?,?,?,threadId,editTools,(SELECT MAX(sequence) FROM events WHERE sessionId=s.id)
      FROM sessions s WHERE id=? AND threadId IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM conversation_threads WHERE sessionId=s.id)`)
      .run(profile, agent, model ?? '', session)
  }

  views(onlySession?: string) {
    const rows = this.db
      .prepare(
        `SELECT sessionId,profile,agent,editTools,model,usedTokens,windowTokens FROM conversation_threads ${onlySession ? 'WHERE sessionId=?' : ''}`
      )
      .all(...(onlySession ? [onlySession] : []))
    const threads = new Map(
      rows.map((r) => [
        `${String(r.sessionId)}/${String(r.profile)}/${String(r.agent)}/${String(r.model)}`,
        r
      ])
    )
    const bound = new Set(rows.map((r) => r.sessionId))
    return (session: string, { profile, agent, model }: Destination, legacyCanEdit: boolean) => {
      const row = threads.get(`${session}/${profile}/${agent}/${model ?? ''}`)
      const editable = row ? !!row.editTools : bound.has(session) || legacyCanEdit
      const usage =
        row && typeof row.usedTokens === 'number'
          ? {
              usedTokens: row.usedTokens,
              windowTokens: typeof row.windowTokens === 'number' ? row.windowTokens : undefined
            }
          : undefined
      return {
        canEdit: agent !== 'Gemini CLI' && (agent === 'Claude Code' || editable),
        usage
      }
    }
  }

  open(session: string, run: string, destination: Destination) {
    this.adopt(session, destination)
    const { profile, agent } = destination
    const row = this.db
      .prepare(`SELECT threadId,editTools,through,toolScope,model,usedTokens,windowTokens FROM conversation_threads
      WHERE sessionId=? AND profile=? AND agent=? AND model=?`)
      .get(session, profile, agent, destination.model ?? '')
    const through = Number(
      this.db.prepare('SELECT MAX(sequence) AS n FROM events WHERE sessionId=?').get(session)?.n ??
        0
    )
    const after = Number(row?.through ?? 0)
    const windowTokens = typeof row?.windowTokens === 'number' ? row.windowTokens : undefined
    const usedTokens = windowTokens && typeof row?.usedTokens === 'number' ? row.usedTokens : 0
    const markPending = () => {
      if (row) {
        this.db
          .prepare('UPDATE conversation_threads SET pending=? WHERE sessionId=? AND threadId=?')
          .run(run, session, row.threadId)
      }
    }
    return {
      canEdit: !row || !!row.editTools,
      original: !through,
      prepareContext: (prompt: string, images: number, toolScope?: string) => {
        const changed =
          !!row &&
          toolScope !== undefined &&
          (row.toolScope ??
            (agent === 'Codex'
              ? row.editTools
                ? 'managed/extensions'
                : 'chat/extensions'
              : 'managed')) !== toolScope
        const window = windowTokens && Math.max(1, windowTokens - images * 1024)
        const rebuild = () => handoff(this.db, session, 0, through, prompt, window)
        const recent = changed
          ? []
          : handoff(this.db, session, after, through, prompt, window, usedTokens)
        const nativeWindow = (agent === 'Codex' || agent === 'Antigravity') && through === after
        const compacted =
          !changed &&
          !!window &&
          usedTokens > 0 &&
          usedTokens + tokens(prompt) + tokens(historyPrompt(recent)) >=
            (nativeWindow ? window : Math.min(window * 0.8, window - 2048))
        const history = changed || compacted ? rebuild() : recent
        if ((changed || compacted) && !history.length) {
          throw new Error('没有足够空间保留会话上下文，请缩短消息或减少附件')
        }
        return {
          threadId: row && !changed && !compacted ? String(row.threadId) : undefined,
          markPending: () => {
            if (!compacted && !changed) {
              markPending()
            }
          },
          compacted,
          history,
          rebuild
        }
      }
    }
  }

  // Unacknowledged writes can include a partial history injection. Never replay into that thread.
  finish(session: string, run: string, thread?: Thread) {
    if (!thread) {
      this.db.prepare('DELETE FROM conversation_threads WHERE pending=?').run(run)
      return
    }
    const { profile, agent, id, editTools, model, usage } = thread
    this.db
      .prepare(`INSERT INTO conversation_threads(sessionId,profile,agent,threadId,editTools,through,model,usedTokens,windowTokens,toolScope)
      VALUES(?,?,?,?,?,(SELECT MAX(sequence) FROM events WHERE sessionId=?),?,?,?,?)
      ON CONFLICT(sessionId,profile,agent,model) DO UPDATE SET threadId=excluded.threadId,
      editTools=excluded.editTools,through=excluded.through,pending=NULL,
      model=excluded.model, usedTokens=excluded.usedTokens,windowTokens=excluded.windowTokens,toolScope=excluded.toolScope`)
      .run(
        session,
        profile,
        agent,
        id,
        Number(editTools),
        session,
        model ?? '',
        usage?.usedTokens ?? null,
        usage?.windowTokens ?? null,
        thread.toolScope ?? null
      )
    this.db
      .prepare('UPDATE sessions SET threadId=?,editTools=? WHERE id=? AND runId=?')
      .run(id, Number(editTools), session, run)
  }
}

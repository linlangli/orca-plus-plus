import { randomUUID } from 'node:crypto'
import { transaction } from './transaction'
import type { Database } from '../adapters/orca/runtime'
import { codexBotId, botSettings, type BotAction, type BotSettings } from '../../protocol/bots'
export class ChatStore {
  constructor(
    private db: Database,
    private reset: () => void
  ) {}
  manage(a: BotAction, create: (id: string, settings: BotSettings) => string) {
    if (a.kind === 'create') {
      return { id: create(randomUUID(), a.settings) }
    }
    if (a.kind === 'read') {
      return { id: a.id, settings: this.read(a.id) }
    }
    if (a.kind === 'edit') {
      this.update(a.id, a.settings)
    } else {
      this.remove(a.id, a.runId, 'bot')
    }
    return { id: a.id }
  }
  initialize() {
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS custom_bots(id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE, avatar TEXT NOT NULL,instructions TEXT NOT NULL);CREATE TABLE IF NOT EXISTS bot_preferences(id TEXT PRIMARY KEY REFERENCES custom_bots(id) ON DELETE CASCADE,memory TEXT NOT NULL,disabled INTEGER NOT NULL)'
    )
  }
  private preferences(id: string, settings: BotSettings) {
    this.db
      .prepare('INSERT OR REPLACE INTO bot_preferences VALUES(?,?,?)')
      .run(id, settings.memory ?? '', Number(!!settings.disabled))
  }
  prompt(id: string) {
    const prefs = this.db.prepare('SELECT * FROM bot_preferences WHERE id=?').get(id)
    if (prefs?.disabled) {
      throw new Error('此 Bot 已停用，请先在管理页启用')
    }
    const text = this.db
      .prepare(
        'SELECT instructions FROM custom_bots WHERE id=? UNION ALL SELECT instructions FROM branch_roles WHERE sessionId=?'
      )
      .get(id, id)?.instructions
    return text || prefs?.memory
      ? `当前 Bot 角色设定（沿用现有工具权限）：\n${String(text ?? '')}${prefs?.memory ? `\n专属记忆：${String(prefs.memory)}` : ''}\n\n本轮消息：\n`
      : undefined
  }
  read(id: string) {
    const row = this.db
      .prepare(
        'SELECT title AS name,avatar,instructions FROM custom_bots JOIN sessions USING(id) WHERE id=?'
      )
      .get(id)
    if (!row) {
      throw new Error('Bot 不存在')
    }
    const prefs = this.db.prepare('SELECT memory,disabled FROM bot_preferences WHERE id=?').get(id)
    return botSettings.parse({ ...row, memory: prefs?.memory ?? '', disabled: !!prefs?.disabled })
  }
  update(id: string, settings: BotSettings) {
    transaction(this.db, () => {
      this.read(id)
      this.preferences(id, settings)
      if (
        this.db
          .prepare(
            "SELECT 1 FROM sessions WHERE id=? AND (status IN ('approval','running','stopping') OR EXISTS(SELECT 1 FROM message_queue WHERE sessionId=?))"
          )
          .get(id, id)
      ) {
        throw new Error('请先结束任务并处理排队消息')
      }
      this.db
        .prepare('UPDATE custom_bots SET avatar=?,instructions=? WHERE id=?')
        .run(settings.avatar, settings.instructions, id)
      this.db.prepare('UPDATE sessions SET title=? WHERE id=?').run(settings.name, id)
    })
  }
  create(id: string, path: string, settings?: BotSettings) {
    return transaction(this.db, () => {
      const existing = this.db
        .prepare("SELECT id FROM workspaces WHERE id=? AND kind='chat' AND path=?")
        .get(id, path)
      if (!existing) {
        const bot = id === codexBotId || !!settings
        this.db
          .prepare("INSERT INTO workspaces(id,path,name,kind) VALUES (?,?,?,'chat')")
          .run(id, path, bot ? 'Bots' : 'Chats')
        this.db
          .prepare(
            "INSERT INTO sessions(id,workspaceId,title,status,customTitle) VALUES (?,?,?,'idle',?)"
          )
          .run(id, id, settings?.name ?? (bot ? 'Codex' : '新聊天'), bot ? 1 : 0)
        if (settings) {
          this.db
            .prepare('INSERT INTO custom_bots VALUES(?,?,?)')
            .run(id, settings.avatar, settings.instructions)
          this.preferences(id, settings)
        }
      } else if (settings) {
        throw new Error('Bot 已存在')
      }
      return id
    })
  }

  remove(
    id: string,
    runId: string | null,
    target: 'bot' | 'chat' | { projectId: string } = 'chat'
  ) {
    const project = typeof target === 'object'
    const destroy = target === 'bot'
    transaction(this.db, () => {
      const row = this.db
        .prepare(`SELECT s.status,s.runId FROM sessions s JOIN workspaces w ON s.workspaceId=w.id
        WHERE s.id=? AND ((? IS NULL AND w.id=s.id AND w.kind='chat')
          OR (w.kind='folder' AND w.projectId=? AND w.archived=0
            AND s.id NOT IN (SELECT id FROM archived_sessions)))`)
        .get(id, project ? target.projectId : null, project ? target.projectId : null)
      if (!row || row.runId !== runId) {
        throw new Error('聊天已变化，请重新确认')
      }
      if (
        ['running', 'stopping', 'approval'].includes(String(row.status)) ||
        this.db.prepare('SELECT 1 FROM message_queue WHERE sessionId=?').get(id)
      ) {
        throw new Error('请先结束任务并处理排队消息')
      }
      if (this.db.prepare('SELECT 1 FROM merge_sources WHERE sourceId=?').get(id)) {
        throw new Error('此会话被其他会话引用，请改用归档以保留来源。')
      }
      if (project) {
        this.db
          .prepare('DELETE FROM file_edits WHERE runId IN (SELECT id FROM runs WHERE sessionId=?)')
          .run(id)
      }
      this.db
        .prepare('DELETE FROM supplements WHERE runId IN (SELECT id FROM runs WHERE sessionId=?)')
        .run(id)
      this.db.prepare('DELETE FROM queue_state WHERE sessionId=?').run(id)
      this.db.prepare('DELETE FROM session_merges WHERE sessionId=?').run(id)
      this.db.prepare('DELETE FROM events WHERE sessionId=?').run(id)
      this.db.prepare('DELETE FROM runs WHERE sessionId=?').run(id)
      const custom = this.db.prepare('SELECT 1 FROM custom_bots WHERE id=?').get(id)
      if (destroy && !custom) {
        throw new Error('Bot 不存在')
      }
      if (id === codexBotId || (custom && !destroy)) {
        this.db
          .prepare(
            "UPDATE sessions SET threadId=NULL,runId=NULL,approvalId=NULL,status='idle' WHERE id=?"
          )
          .run(id)
      } else {
        this.db.prepare('DELETE FROM sessions WHERE id=?').run(id)
        if (!project) {
          this.db.prepare('DELETE FROM workspaces WHERE id=?').run(id)
        }
      }
    })
    // SQLite may reuse the last event sequence after deletion.
    this.reset()
  }
}

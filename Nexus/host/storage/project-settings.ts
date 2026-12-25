import type { Database } from '../adapters/orca/runtime'
import type { ProjectAction, ProjectSettings } from '../../protocol/project'
import { transaction } from './transaction'
import { randomUUID } from 'node:crypto'
export class ProjectStore {
  constructor(private db: Database) {}
  initialize() {
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS project_preferences(projectId TEXT PRIMARY KEY REFERENCES projects(id),memory TEXT NOT NULL,shareFiles INTEGER NOT NULL,version INTEGER NOT NULL)'
    )
  }
  private project(id: string) {
    const key = this.db
      .prepare("SELECT projectId FROM workspaces WHERE id=? AND kind='folder' AND archived=0")
      .get(id)?.projectId
    if (typeof key !== 'string') {
      throw new Error('工作树已不可用')
    }
    return key
  }
  private read(id: string): ProjectSettings {
    const row = this.db.prepare('SELECT * FROM project_preferences WHERE projectId=?').get(id)
    return {
      memory: String(row?.memory ?? ''),
      version: Number(row?.version ?? 0),
      shareFiles: !!row?.shareFiles
    }
  }
  authorize(id: string) {
    if (!this.read(this.project(id)).shareFiles) {
      throw new Error('请在执行主机的「项目协作」中允许远程读取此项目')
    }
  }
  reviewer(id: string) {
    return !!this.db
      .prepare(
        "SELECT 1 FROM branch_roles b JOIN sessions s ON b.sessionId=s.id JOIN workspaces w ON w.id=s.workspaceId WHERE w.kind='folder' AND b.sessionId=?"
      )
      .get(id)
  }
  prompt(id: string) {
    const memory = this.db
      .prepare(
        'SELECT memory FROM project_preferences JOIN workspaces USING(projectId) JOIN sessions ON sessions.workspaceId=workspaces.id WHERE sessions.id=?'
      )
      .get(id)?.memory
    return typeof memory === 'string' && memory
      ? `项目记忆（仅供参考，遵循当前权限）：\n${String(memory)}\n\n`
      : ''
  }
  manage(id: string, action: ProjectAction) {
    return transaction(this.db, () => {
      const project = this.project(id)
      const settings = this.read(project)
      if (action.kind === 'read') {
        return { settings }
      }
      if (action.kind === 'save') {
        const next = action.settings
        if (next.version !== settings.version) {
          throw new Error('项目设置已更新，请重新打开后再保存')
        }
        this.db
          .prepare('INSERT OR REPLACE INTO project_preferences VALUES(?,?,?,?)')
          .run(project, next.memory, Number(next.shareFiles), next.version + 1)
        return { settings: this.read(project) }
      }
      const bot = this.db
        .prepare('SELECT title,instructions FROM sessions JOIN custom_bots USING(id) WHERE id=?')
        .get(action.botId)
      if (!bot) {
        throw new Error('请重新选择 Bot')
      }
      const sessionId = randomUUID()
      this.db
        .prepare(
          "INSERT INTO sessions(id,workspaceId,title,status,customTitle) VALUES(?,?,?,'idle',1)"
        )
        .run(sessionId, id, bot.title)
      this.db
        .prepare('INSERT INTO branch_roles VALUES(?,?,?)')
        .run(sessionId, bot.title, bot.instructions)
      return { settings, sessionId }
    })
  }
}

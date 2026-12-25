import type { Database } from '../adapters/orca/runtime'
import type { ProjectAction, ProjectSettings } from '../../protocol/project'
import { transaction } from './transaction'
import { randomUUID } from 'node:crypto'
export class ProjectStore {
  constructor(private db: Database) {}
  initialize() {
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS project_preferences(projectId TEXT PRIMARY KEY REFERENCES projects(id),memory TEXT NOT NULL,shareFiles INTEGER NOT NULL,version INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS tree_memory(workspaceId TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,memory TEXT NOT NULL);CREATE TABLE IF NOT EXISTS memory_versions(scope TEXT,version INTEGER,body TEXT,source TEXT,time INTEGER,PRIMARY KEY(scope,version))'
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
  private history(project: string, id: string) {
    return [project, `tree:${id}`].flatMap((scope, i) =>
      this.db
        .prepare('SELECT * FROM memory_versions WHERE scope=? ORDER BY version DESC LIMIT 20')
        .all(scope)
        .map((r) => ({
          tree: i === 1,
          version: Number(r.version),
          text: String(r.body),
          source: String(r.source),
          time: Number(r.time)
        }))
    )
  }
  private read(id: string, workspace?: string): ProjectSettings {
    const row = this.db.prepare('SELECT * FROM project_preferences WHERE projectId=?').get(id)
    return {
      workspaceMemory: workspace
        ? String(
            this.db.prepare('SELECT memory FROM tree_memory WHERE workspaceId=?').get(workspace)
              ?.memory ?? ''
          )
        : undefined,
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
    const row = this.db
      .prepare(
        'SELECT p.memory AS general,t.memory AS local FROM sessions s JOIN workspaces w ON s.workspaceId=w.id LEFT JOIN project_preferences p ON p.projectId=w.projectId LEFT JOIN tree_memory t ON t.workspaceId=w.id WHERE s.id=?'
      )
      .get(id)
    return [
      row?.general ? `项目记忆（仅供参考，遵循当前权限）：\n${String(row.general)}` : '',
      row?.local ? `当前工作树记忆（仅供参考）：\n${String(row.local)}` : ''
    ]
      .filter(Boolean)
      .map((x) => `${x}\n\n`)
      .join('')
  }
  manage(id: string, action: ProjectAction) {
    return transaction(this.db, () => {
      const project = this.project(id)
      const settings = this.read(project, id)
      if (action.kind === 'read') {
        return { settings, history: this.history(project, id) }
      }
      if (action.kind === 'save') {
        const next = action.settings
        if (next.version !== settings.version) {
          throw new Error('项目设置已更新，请重新打开后再保存')
        }
        this.db
          .prepare('INSERT OR REPLACE INTO project_preferences VALUES(?,?,?,?)')
          .run(project, next.memory, Number(next.shareFiles), next.version + 1)
        const tree = next.workspaceMemory ?? settings.workspaceMemory ?? ''
        this.db.prepare('INSERT OR REPLACE INTO tree_memory VALUES(?,?)').run(id, tree)
        for (const [scope, old, value] of [
          [project, settings.memory, next.memory],
          [`tree:${id}`, settings.workspaceMemory ?? '', tree]
        ]) {
          if (old === value) {
            continue
          }
          const add = this.db.prepare('INSERT OR IGNORE INTO memory_versions VALUES(?,?,?,?,?)')
          if (!this.db.prepare('SELECT 1 FROM memory_versions WHERE scope=?').get(scope)) {
            add.run(scope, next.version, old, '初始版本', Date.now())
          }
          add.run(
            scope,
            next.version + 1,
            value,
            (scope === project ? action.source : action.treeSource) || '手动编辑',
            Date.now()
          )
          this.db
            .prepare(
              'DELETE FROM memory_versions WHERE scope=? AND version NOT IN (SELECT version FROM memory_versions WHERE scope=? ORDER BY version DESC LIMIT 20)'
            )
            .run(scope, scope)
        }
        return { settings: this.read(project, id), history: this.history(project, id) }
      }
      const bot = this.db
        .prepare(
          'SELECT title,instructions FROM sessions JOIN custom_bots USING(id) LEFT JOIN bot_preferences USING(id) WHERE id=? AND COALESCE(disabled,0)=0'
        )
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

import type { Database } from '../adapters/orca/runtime'
import { readRasterImageDimensions } from '../../core/shared/file-preview/raster-image-dimensions'
import { citations, type Citation } from '../../protocol/citations'
import { imageInputs } from '../../protocol/images'
import { transaction } from './transaction'
import { mergeContext } from './merge'
export class SessionLinks {
  constructor(private db: Database) {}
  initialize() {
    this.db
      .exec(`CREATE TABLE IF NOT EXISTS message_images(runId TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS message_refs(runId TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, data TEXT NOT NULL);

 CREATE TABLE IF NOT EXISTS branch_roles(sessionId TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE, name TEXT NOT NULL,instructions TEXT NOT NULL)`)
  }
  isReplay(sessionId: string, runId: string, prompt: string, refs: Citation[], images: string[]) {
    const previous = this.db.prepare('SELECT sessionId,prompt FROM runs WHERE id=?').get(runId)
    if (previous) {
      if (
        previous.sessionId !== sessionId ||
        previous.prompt !== prompt ||
        JSON.stringify(this.references(sessionId, runId)) !== JSON.stringify(refs) ||
        JSON.stringify(this.images(sessionId, runId)) !== JSON.stringify(images)
      ) {
        throw new Error('请求标识已用于其他内容')
      }
      return true
    }

    return false
  }
  save(runId: string, refs: Citation[], images: string[]) {
    if (refs.length) {
      this.saveReferences(runId, refs)
    }
    if (images.length) {
      this.saveImages(runId, images)
    }
  }
  references(id: string, runId: string) {
    const data = this.db
      .prepare(
        'SELECT data FROM message_refs JOIN runs ON runs.id=message_refs.runId WHERE runs.sessionId=? AND runs.id=?'
      )
      .get(id, runId)?.data
    return typeof data === 'string' ? citations.parse(JSON.parse(data)) : []
  }
  saveReferences(runId: string, items: Citation[]) {
    this.db
      .prepare('INSERT INTO message_refs VALUES(?,?)')
      .run(runId, JSON.stringify(citations.parse(items)))
  }
  images(id: string, runId: string) {
    const data = this.db
      .prepare(
        'SELECT data FROM message_images JOIN runs ON runs.id=message_images.runId WHERE runs.sessionId=? AND runs.id=?'
      )
      .get(id, runId)?.data
    return typeof data === 'string' ? imageInputs.parse(JSON.parse(data)) : []
  }
  saveImages(runId: string, images: string[]) {
    for (const url of imageInputs.parse(images)) {
      const dimensions = readRasterImageDimensions(
        Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
      )
      if (!dimensions || dimensions.width * dimensions.height > 40000000) {
        throw new Error('图片尺寸过大或无法识别')
      }
    }
    this.db.prepare('INSERT INTO message_images VALUES(?,?)').run(runId, JSON.stringify(images))
  }
  role(id: string) {
    return this.db
      .prepare(
        `SELECT title AS name,instructions FROM custom_bots JOIN sessions USING(id) WHERE id=? UNION ALL SELECT name,instructions FROM branch_roles WHERE sessionId=?`
      )
      .get(id, id)
  }
  branchHistory(id: string) {
    const context = this.db
      .prepare(
        `SELECT context FROM session_merges m JOIN sessions s ON s.id=m.sessionId JOIN workspaces w ON w.id=s.workspaceId WHERE m.sessionId=? AND m.request='{}' AND w.kind='folder' AND w.archived=0`
      )
      .get(id)?.context
    if (typeof context !== 'string') {
      throw new Error('分支历史不可用，请重新打开合并预览')
    }
    return context
  }
  impact(profile: string, matches: (id: string) => boolean) {
    return this.db
      .prepare(
        `SELECT s.id,s.title,COUNT(q.id) AS queued FROM sessions s LEFT JOIN message_queue q
        ON s.id=q.sessionId AND CASE WHEN json_valid(q.account) THEN json_extract(q.account,'$.route.profile') END=?
        GROUP BY s.id`
      )
      .all(profile)
      .filter((s) => !!s.queued || matches(String(s.id)))
      .map((s) => ({ title: String(s.title), queued: Number(s.queued) }))
  }
  mergedHistory(id: string) {
    return mergeContext(this.db, id)
  }
  unused(id: string) {
    return !!this.db.prepare('SELECT 1 FROM sessions WHERE id=? AND runId IS NULL').get(id)
  }
  inherited(id: string) {
    const row = this.db
      .prepare("SELECT context FROM session_merges WHERE sessionId=? AND request='{}'")
      .get(id)
    return typeof row?.context === 'string' ? row.context : undefined
  }
  carry(id: string, context?: string, roleFrom?: string) {
    transaction(this.db, () => {
      if (roleFrom) {
        const role = this.role(roleFrom)
        if (
          !role ||
          !this.db
            .prepare(
              `SELECT 1 FROM sessions target JOIN workspaces w ON target.workspaceId=w.id JOIN sessions source ON source.id=? WHERE target.id=? AND target.runId IS NULL AND w.archived=0 AND (w.kind='chat' OR target.workspaceId=source.workspaceId)`
            )
            .get(roleFrom, id) ||
          this.role(id)
        ) {
          throw new Error('Bot 角色不可用')
        }
        this.db
          .prepare('INSERT INTO branch_roles VALUES(?,?,?)')
          .run(id, role.name, role.instructions)
      }
      if (!context) {
        return
      }

      this.db
        .prepare(
          `INSERT INTO session_merges(sessionId,request,summary,context) SELECT id,'{}',0,? FROM sessions WHERE id=? AND runId IS NULL`
        )
        .run(context, id)
    })
  }
}

import { createHash } from 'node:crypto'
import type { ReviewTarget, ReviewResult, EditReview } from '../../protocol/edits'
import type { Journal } from '../storage/journal'
import { sameFile, type TextChange } from '../storage/change-log'
import { readState, writeState } from './guarded-text'
import { planFile } from './edit-plan'

export class EditReviewService {
  private writing?: Promise<ReviewResult>
  constructor(private readonly journal: Journal) {}
  get busy() {
    return !!this.writing
  }
  async drain() {
    await this.writing?.catch(() => {})
  }

  private async plan(target: ReviewTarget, edit?: TextChange, device?: string) {
    const { runId } = target
    const log = this.journal.changes
    const run = log.run(runId)
    if (edit ? !run.active : run.active) {
      throw new Error('任务状态已更新，请等待本轮结束后重试')
    }
    const history = log.history(runId)
    const files = edit ? new Map([[edit.path, [edit]]]) : history.files
    const action = edit ? 'apply' : history.action
    if (!files.size) {
      throw new Error('没有可核对的本轮修改')
    }
    const plans = []
    for (const [path, changes] of files) {
      const writer = log.writer(run.workspaceId, path)
      plans.push(
        await planFile(
          run.root,
          changes,
          writer,
          edit ? run.sessionId : undefined,
          target.replaceRevision
        )
      )
    }
    if (
      target.replaceRevision !== undefined &&
      (!edit || plans[0]?.file.replaceRevision !== target.replaceRevision)
    ) {
      throw new Error('冲突版本已变化，请重新核对')
    }
    const stamp = createHash('sha256')
      .update(JSON.stringify([device, runId, target.approvalId, action, history.lastId, plans]))
      .digest('hex')
    const review: EditReview = { action, stamp, files: plans.map((p) => p.file) }
    if (Buffer.byteLength(JSON.stringify(review)) > 4 * 1024 * 1024) {
      throw new Error('预览内容超过限制，请逐文件核对')
    }
    return { review, changes: plans.flatMap((p) => (p.change ? [p.change] : [])), run }
  }

  async applyAutomatic(runId: string, edit: TextChange, signal: AbortSignal, onWrite: () => void) {
    const target = { runId }
    const review = await this.preview(target, edit)
    const result = await this.confirm(target, review.stamp, edit, () => {
      signal.throwIfAborted()
      onWrite()
    })
    return !result.failed && result.completed.includes(edit.path)
  }
  async preview(target: ReviewTarget, edit?: TextChange, device?: string) {
    return (await this.plan(target, edit, device)).review
  }
  async confirm(
    target: ReviewTarget,
    stamp: string,
    edit: TextChange | undefined,
    check: () => void,
    device?: string
  ) {
    if (this.writing) {
      throw new Error('另一个文件操作正在保存，请稍后刷新预览')
    }
    this.writing = this.execute(target, stamp, edit, check, device)
    try {
      return await this.writing
    } finally {
      this.writing = undefined
    }
  }
  private async execute(
    target: ReviewTarget,
    stamp: string,
    edit: TextChange | undefined,
    check: () => void,
    device?: string
  ): Promise<ReviewResult> {
    const { review, changes, run } = await this.plan(target, edit, device)
    if (review.stamp !== stamp) {
      throw new Error('文件或会话已变化，请刷新预览再确认')
    }
    if (review.files.some((file) => file.conflict)) {
      throw new Error('检测到冲突，未修改任何文件')
    }
    this.journal.changes.run(target.runId)
    check()
    const result: ReviewResult = { completed: [], skipped: [] }
    const { runId } = target
    const log = this.journal.changes
    const verb = { apply: '修改', undo: '撤销', redo: '重新应用' }[review.action]
    for (const [index, change] of changes.entries()) {
      try {
        const id = log.prepare(runId, review.action, change)
        const revision = await writeState(run.root, change.path, change.before, change.after)
        const installed = await readState(run.root, change.path)
        if (!sameFile(installed, change.after) || installed?.revision !== revision) {
          throw new Error('写后版本不一致，请核对磁盘内容')
        }
        log.finish(id, installed?.revision)
        result.completed.push(change.path)
      } catch (reason) {
        result.skipped = changes.slice(index + 1).map((c) => c.path)
        result.failed = `${change.path} · ${reason instanceof Error ? reason.message : '保存结果未确认'}`
        this.journal.event(
          run.sessionId,
          runId,
          'notice',
          `${verb}未能确认 · ${change.path}，请先核对文件`
        )
        break
      }
    }
    return result
  }
}

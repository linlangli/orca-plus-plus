import { createHash } from 'node:crypto'
import { createTwoFilesPatch, OMIT_HEADERS } from 'diff'
import type { ReviewTarget, ReviewResult, EditReview } from '../../protocol/edits'
import type { Journal } from '../storage/journal'
import type { TextChange, ChangeLog } from '../storage/change-log'
import { readGuarded, reconcileText, validateText, writeGuarded } from './guarded-text'

function patch(path: string, a: string, b: string) {
  const text = createTwoFilesPatch(path, path, a, b, undefined, undefined, {
    timeout: 160,
    context: 3,
    headerOptions: OMIT_HEADERS
  })
  if (text === undefined) {
    throw new Error('差异过大，无法确认本次变更')
  }
  return text
}
type FileReview = EditReview['files'][number]
function oneSharedLine(base: string, left: string, right: string) {
  const rows = base.split('\n')
  const a = left.split('\n')
  const b = right.split('\n')
  if (rows.length !== a.length || rows.length !== b.length) {
    return false
  }
  const updated = rows.filter((line, i) => line !== a[i] || line !== b[i])
  return updated.length === 1 && left !== right
}
async function planFile(
  root: string,
  changes: TextChange[],
  writer: ReturnType<ChangeLog['writer']>,
  proposalSession?: string,
  replaceRevision?: number
) {
  const { path, before } = changes[0]
  const current = await readGuarded(root, path)
  const file: FileReview = { path, patch: '' }
  if (current !== before) {
    file.concurrent = patch(path, before, current)
    if (writer?.text === current) {
      file.lastWriter = writer.title
    }
  }
  let next = current
  for (const step of changes) {
    const combined = reconcileText(step.before, step.after, next)
    if (
      combined === null &&
      proposalSession &&
      writer &&
      writer.sessionId !== proposalSession &&
      writer.before === before &&
      writer.text === current &&
      oneSharedLine(before, current, step.after)
    ) {
      file.replaceRevision = writer.revision
      if (replaceRevision === writer.revision) {
        next = step.after
        break
      }
      file.conflict = '两个会话修改了同一行。可保留磁盘内容，或先预览采用本会话后的差异。'
      file.patch = patch(path, before, step.after)
      return { file }
    }
    if (combined === null || (combined === next && step.before !== step.after)) {
      file.conflict =
        combined === null
          ? '相同行或无法确认的区域有修改，请保留当前文件并重新核对'
          : '对应改动已存在，无法确认归属'
      file.patch = patch(path, step.before, step.after)
      return { file }
    }
    next = combined
  }
  if (current === next) {
    file.conflict = '本轮没有可单独应用的净变更'
    return { file }
  }
  validateText(next)
  file.patch = patch(path, current, next)
  return { file, change: { path, before: current, after: next } }
}

export class EditReviewService {
  private writing?: Promise<ReviewResult>
  constructor(private readonly journal: Journal) {}
  get busy() {
    return !!this.writing
  }
  async drain() {
    await this.writing?.catch(() => {})
  }

  private async plan(target: ReviewTarget, edit?: TextChange) {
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
      .update(JSON.stringify([runId, target.approvalId, action, history.lastId, plans]))
      .digest('hex')
    const review: EditReview = { action, stamp, files: plans.map((p) => p.file) }
    if (Buffer.byteLength(JSON.stringify(review)) > 4 * 1024 * 1024) {
      throw new Error('预览内容超过限制，请逐文件核对')
    }
    return { review, changes: plans.flatMap((p) => (p.change ? [p.change] : [])), run }
  }

  async preview(target: ReviewTarget, edit?: TextChange) {
    return (await this.plan(target, edit)).review
  }
  async confirm(
    target: ReviewTarget,
    stamp: string,
    edit: TextChange | undefined,
    check: () => void
  ) {
    if (this.writing) {
      throw new Error('另一个文件操作正在保存，请稍后刷新预览')
    }
    this.writing = this.execute(target, stamp, edit, check)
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
    check: () => void
  ): Promise<ReviewResult> {
    const { review, changes, run } = await this.plan(target, edit)
    if (review.stamp !== stamp) {
      throw new Error('文件或会话已变化，请刷新预览再确认')
    }
    if (review.files.some((file) => file.conflict)) {
      throw new Error('检测到冲突，未修改任何文件')
    }
    check()
    const result: ReviewResult = { completed: [], skipped: [] }
    const { runId } = target
    const log = this.journal.changes
    const verb = { apply: '修改', undo: '撤销', redo: '重新应用' }[review.action]
    for (const [index, change] of changes.entries()) {
      try {
        const id = log.prepare(runId, review.action, change)
        await writeGuarded(run.root, change.path, change.before, change.after)
        if ((await readGuarded(run.root, change.path)) !== change.after) {
          throw new Error('写后版本不一致，请核对磁盘内容')
        }
        log.finish(id)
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

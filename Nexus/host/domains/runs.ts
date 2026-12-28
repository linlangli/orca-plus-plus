import type { Decision } from '../../protocol/questions'
import {
  activeRun,
  dismiss,
  type ActiveRun,
  type Inquiry,
  questionSummary,
  resolveDecision
} from './run-approval'
import type { Selection } from '../../protocol/routing'
import { dispatchTurn } from './execution-plan'
import { randomUUID } from 'node:crypto'
import { folder } from './workspace-folder'
import { drainCodexPool } from '../adapters/orca/codex-pool'
import type { AgentInput } from '../adapters/orca/codex'
import type { Routing } from './routing'
import type { Journal, MessageAttachments } from '../storage/journal'
import { EditReviewService } from './edit-review'
import { operation, type TextChange } from '../storage/change-log'
import type { ReviewTarget } from '../../protocol/edits'

const reviewer = (id?: string) => (id ? `配对设备 ${id.slice(0, 8)}` : '执行主机')

export { folder }
export class Runs {
  settled?: (sessionId: string, completed: boolean) => void
  private readonly active = new Map<string, ActiveRun>()
  private readonly edits: EditReviewService
  constructor(
    private readonly journal: Journal,
    private readonly routing: Routing
  ) {
    this.edits = new EditReviewService(journal)
  }
  get busy() {
    return this.active.size > 0 || this.edits.busy
  }

  canSteer(runId: string) {
    return this.capabilities(runId).canSteer
  }
  capabilities(runId: string) {
    const run = this.active.get(runId)
    if (!run) {
      return { canSteer: false }
    }
    const next = this.routing.execution(this.journal, run.sessionId)
    const changed = (
      ['profile', 'model', 'agent', 'effort', 'chatEdit', 'readOnly', 'fullAccess'] as const
    ).some((key) => next[key] !== run.choice[key])
    return {
      previews: run.previews.snapshot(),
      questions: run.approval?.inquiry?.questions,
      nextRoute: changed || undefined,
      canSteer: !changed && !!run.steer
    }
  }
  get writing() {
    return this.edits.busy
  }
  supplement(sessionId: string, runId: string, id: string, text: string, accepted: () => void) {
    const run = this.active.get(runId)
    if (
      !run?.steer ||
      !this.canSteer(runId) ||
      run.sessionId !== sessionId ||
      run.approval ||
      run.controller.signal.aborted
    ) {
      throw new Error('当前轮次还未就绪或已经结束，请先排队')
    }
    return run.steer(id, text, accepted)
  }
  send(
    sessionId: string,
    runId: string,
    prompt: string,
    input = prompt,
    queueVersion?: number,
    files: MessageAttachments = {},
    selected?: Selection
  ) {
    const { choice, agent } = this.routing.checkInput(
      this.journal,
      sessionId,
      files.images,
      selected
    )
    const target = this.journal.begin(
      sessionId,
      runId,
      prompt,
      { profile: choice.profile, agent, model: choice.model },
      queueVersion,
      files
    )
    if (target) {
      const run = activeRun(sessionId, choice, () => this.journal.capabilitiesChanged())
      this.active.set(runId, run)
      run.completion = this.execute(runId, run, target, input, files.images)
    }
    return runId
  }

  private async execute(
    runId: string,
    run: ActiveRun,
    target: NonNullable<ReturnType<Journal['begin']>>,
    prompt: string,
    images?: string[]
  ) {
    const { sessionId, controller } = run
    const { signal } = controller
    let completed = false
    try {
      if (folder(target.cwd) !== target.cwd) {
        throw new Error('工作目录已改变，请核对后重新打开')
      }
      const { choice } = run
      const cancelPending = () => !run.approval?.writing && dismiss(run, false)
      const onEvent: AgentInput['onEvent'] = (type, text, checkpoint) => {
        if (signal.aborted || !text || this.active.get(runId) !== run) {
          return
        }
        for (const part of text.match(/.{1,8192}/gsu) ?? []) {
          this.journal.event(sessionId, runId, type, part, checkpoint)
          checkpoint &&= { step: checkpoint.step, phase: 'output' }
        }
      }
      const thread = await dispatchTurn(this.journal, this.routing, target, choice, {
        sessionId,
        runId,
        signal,
        prompt,
        images,
        onEvent,
        previews: run.previews,
        cancel: cancelPending,
        askUser: async (questions) => {
          const inquiry: Inquiry = { questions }
          await this.ask(runId, run, questionSummary(questions), undefined, inquiry)
          return inquiry.answers ?? []
        },
        approve: (summary) => this.ask(runId, run, summary),
        onReady: (steer) => {
          run.steer = steer
          this.journal.capabilitiesChanged()
        },
        edit: (edit) => {
          if (choice.fullAccess && !choice.readOnly) {
            return this.edits
              .applyAutomatic(runId, edit, signal, () => {
                run.saving = true
              })
              .finally(() => {
                run.saving = false
              })
          }
          const verb = { create: '新增', delete: '删除', modify: '修改' }[operation(edit)]
          return this.ask(runId, run, `${verb}文件 · ${edit.path}`, edit)
        }
      })
      this.journal.transition(sessionId, runId, 'idle', 'done', '已完成', null, thread)
      completed = true
    } catch (error) {
      const message = error instanceof Error ? error.message : '执行失败'
      if (signal.aborted) {
        this.journal.transition(sessionId, runId, 'stopped', 'done', '已停止')
      } else {
        this.journal.transition(sessionId, runId, 'failed', 'error', message.slice(0, 2000))
      }
    } finally {
      dismiss(run, false)
      this.active.delete(runId)
      this.settled?.(sessionId, completed)
    }
  }

  private ask(
    runId: string,
    run: ActiveRun,
    summary: string,
    edit?: TextChange,
    inquiry?: Inquiry
  ) {
    if (
      this.active.get(runId) !== run ||
      run.controller.signal.aborted ||
      run.approval ||
      !summary ||
      summary.length > 4096
    ) {
      return Promise.resolve(false)
    }
    const id = randomUUID()
    this.journal.transition(
      run.sessionId,
      runId,
      'approval',
      edit ? 'edit' : 'approval',
      summary,
      id
    )
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => this.decide(id, false, undefined, true), 5 * 60 * 1000)
      run.approval = { id, resolve, timer, edit, inquiry }
    })
  }

  decide(id: string, allow: Decision, device?: string, expired = false) {
    for (const [runId, run] of this.active) {
      if (run.approval?.id !== id) {
        continue
      }
      if (run.approval.writing || (allow && run.approval.edit)) {
        throw new Error('请先核对文件变更预览')
      }
      const { inquiry } = run.approval
      const detail = resolveDecision(inquiry, allow, expired, reviewer(device))
      this.journal.transition(run.sessionId, runId, 'running', 'decision', detail)
      if (inquiry && Array.isArray(allow)) {
        inquiry.answers = allow
      }
      dismiss(run, !!allow)
      return
    }
    throw new Error('审批已处理或已失效')
  }

  private pending(target: ReviewTarget) {
    const run = this.active.get(target.runId)
    if (!target.approvalId) {
      return
    }
    const approval = run?.approval
    if (
      !run ||
      !approval?.edit ||
      approval.id !== target.approvalId ||
      run.controller.signal.aborted
    ) {
      throw new Error('文件审批已过期')
    }
    return { run, approval }
  }
  review(target: ReviewTarget, device?: string) {
    return this.edits.preview(target, this.pending(target)?.approval.edit, device)
  }
  async confirm(
    target: ReviewTarget,
    stamp: string,
    device: string | undefined,
    authorize: () => void
  ) {
    const pending = this.pending(target)
    const result = await this.edits.confirm(
      target,
      stamp,
      pending?.approval.edit,
      () => {
        authorize()
        if (pending) {
          this.pending(target)
          pending.approval.writing = true
          clearTimeout(pending.approval.timer)
        }
      },
      device
    )
    if (pending && pending.run.approval === pending.approval) {
      this.journal.transition(
        pending.run.sessionId,
        target.runId,
        'running',
        'decision',
        result.failed ? '保存结果待核对' : `${reviewer(device)}已确认文件变更`
      )
      dismiss(pending.run, !result.failed)
    }
    return result
  }

  stop(runId: string) {
    const run = this.active.get(runId)
    if (!run) {
      throw new Error('任务已结束')
    }
    if (run.controller.signal.aborted) {
      return
    }
    if (run.saving || run.approval?.writing) {
      throw new Error('正在保存文件，请稍后停止')
    }
    this.journal.transition(run.sessionId, runId, 'stopping', 'notice', '正在停止')
    run.controller.abort()
    dismiss(run, false)
  }

  async cancelAll() {
    await this.edits.drain()
    const pending = [...this.active.entries()]
    for (const [id] of pending) {
      this.stop(id)
    }
    await Promise.all(pending.map(([, run]) => run.completion).filter((done) => done !== undefined))
    await drainCodexPool()
  }
}

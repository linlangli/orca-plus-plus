import { randomUUID } from 'node:crypto'
import { realpathSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { runCodex } from '../adapters/orca/codex'
import type { Journal } from '../storage/journal'

type Approval = {
  id: string
  resolve: (decision: boolean) => void
  timer: NodeJS.Timeout
}
type ActiveRun = {
  controller: AbortController
  sessionId: string
  approval?: Approval
  completion?: Promise<void>
}

export function folder(path: string) {
  if (!isAbsolute(path)) {
    throw new Error('请选择绝对路径')
  }
  const root = realpathSync.native(path)
  if (!statSync(root).isDirectory()) {
    throw new Error('请选择目录')
  }
  return root
}

export class Runs {
  private readonly active = new Map<string, ActiveRun>()
  constructor(
    private readonly journal: Journal,
    private readonly home: string
  ) {}
  get busy() {
    return this.active.size > 0
  }

  send(sessionId: string, runId: string, prompt: string) {
    const target = this.journal.begin(sessionId, runId, prompt)
    if (!target) {
      return runId
    }
    const run: ActiveRun = { controller: new AbortController(), sessionId }
    this.active.set(runId, run)
    run.completion = this.execute(runId, run, target, prompt)
    return runId
  }

  private async execute(
    runId: string,
    run: ActiveRun,
    target: NonNullable<ReturnType<Journal['begin']>>,
    prompt: string
  ) {
    const { sessionId, controller } = run
    const { signal } = controller
    try {
      if (folder(target.cwd) !== target.cwd) {
        throw new Error('工作目录已改变，请核对后重新打开')
      }
      await runCodex({
        ...target,
        home: this.home,
        prompt: (target.context ?? '') + prompt,
        signal,
        onThread: (id) => this.journal.thread(sessionId, runId, id),
        onEvent: (type, text) => {
          if (signal.aborted || !text) {
            return
          }
          for (const part of text.match(/.{1,8192}/gsu) ?? []) {
            this.journal.event(sessionId, runId, type, part)
          }
        },
        approve: (summary) => this.ask(runId, run, summary)
      })
      if (signal.aborted) {
        throw signal.reason
      }
      this.journal.transition(sessionId, runId, 'idle', 'done', '已完成')
    } catch (error) {
      const message = error instanceof Error ? error.message : '执行失败'
      if (signal.aborted) {
        this.journal.transition(sessionId, runId, 'stopped', 'done', '已停止')
      } else {
        this.journal.transition(sessionId, runId, 'failed', 'error', message.slice(0, 2000))
      }
    } finally {
      this.dismiss(run, false)
      this.active.delete(runId)
    }
  }

  private ask(runId: string, run: ActiveRun, summary: string) {
    if (run.controller.signal.aborted || run.approval || !summary || summary.length > 4096) {
      return Promise.resolve(false)
    }
    const id = randomUUID()
    this.journal.transition(run.sessionId, runId, 'approval', 'approval', summary, id)
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => this.decide(id, false), 5 * 60 * 1000)
      run.approval = { id, resolve, timer }
    })
  }

  private dismiss(run: ActiveRun, allow: boolean) {
    const pending = run.approval
    if (!pending) {
      return
    }
    run.approval = undefined
    clearTimeout(pending.timer)
    pending.resolve(allow)
  }

  decide(id: string, allow: boolean) {
    for (const [runId, run] of this.active) {
      if (run.approval?.id !== id) {
        continue
      }
      this.journal.transition(
        run.sessionId,
        runId,
        'running',
        'decision',
        allow ? '已允许一次' : '已拒绝'
      )
      this.dismiss(run, allow)
      return
    }
    throw new Error('审批已处理或已失效')
  }

  stop(runId: string) {
    const run = this.active.get(runId)
    if (!run) {
      throw new Error('任务已结束')
    }
    if (run.controller.signal.aborted) {
      return
    }
    this.journal.transition(run.sessionId, runId, 'stopping', 'notice', '正在停止')
    run.controller.abort()
    this.dismiss(run, false)
  }

  async cancelAll() {
    const pending = [...this.active.entries()]
    for (const [id] of pending) {
      this.stop(id)
    }
    await Promise.all(pending.map(([, run]) => run.completion).filter((done) => done !== undefined))
  }
}

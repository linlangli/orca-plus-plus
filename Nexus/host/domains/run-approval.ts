import { randomUUID } from 'node:crypto'
import { CommandPreviews } from '../adapters/orca/command-previews'
import type { Steer } from '../adapters/orca/codex-steer'
import type { Selection } from '../../protocol/routing'
import type { Decision, Question } from '../../protocol/questions'
import type { TextChange } from '../storage/change-log'
import { redactString } from '../../core/shared/observability/redactor'

export type Inquiry = { questions: Question[]; answers?: string[] }
type Approval = {
  id: string
  step?: number
  edit?: TextChange
  writing?: boolean
  inquiry?: Inquiry
  resolve: (decision: boolean) => void
  timer: NodeJS.Timeout
}

export function questionSummary(questions: Question[]) {
  const text = JSON.stringify(questions, [
    'id',
    'question',
    'header',
    'options',
    'label',
    'description'
  ])
  if (text.length > 8192 || redactString(text) !== text) {
    return ''
  }
  return questions.map((q) => q.question).join('\n')
}

export function resolveDecision(
  inquiry: Inquiry | undefined,
  response: Decision,
  expired: boolean,
  actor: string
) {
  if (!inquiry) {
    if (typeof response !== 'boolean') {
      throw new Error('该请求需要明确授权')
    }
    return expired ? '审批超时，已自动拒绝' : `${actor}${response ? '已允许一次' : '已拒绝'}`
  }
  if (response === false) {
    return expired ? '提问超时，已跳过' : `${actor}已跳过问题`
  }
  if (
    !Array.isArray(response) ||
    response.length !== inquiry.questions.length ||
    inquiry.questions.some(
      ({ options, isOther }, i) =>
        redactString(response[i]) !== response[i] ||
        (options?.length && !isOther && !options.some((o) => o.label === response[i]))
    )
  ) {
    throw new Error('请核对回答，勿输入敏感信息')
  }
  return `${actor}已回答问题`
}

export function dismiss(run: ActiveRun, allow: boolean) {
  const pending = run.approval
  if (!pending) {
    return
  }
  run.approval = undefined
  clearTimeout(pending.timer)
  pending.resolve(allow)
}

export type ActiveRun = {
  previews: CommandPreviews
  controller: AbortController
  sessionId: string
  choice: Selection
  saving?: boolean
  approval?: Approval
  completion?: Promise<void>
  steer?: Steer
}

export function activeRun(sessionId: string, choice: Selection, changed: () => void): ActiveRun {
  return {
    sessionId,
    choice,
    controller: new AbortController(),
    previews: new CommandPreviews(changed)
  }
}

export function askRun(
  run: ActiveRun,
  active: () => boolean,
  publish: (type: 'edit' | 'approval', text: string, id: string, step?: number) => void,
  expire: (id: string) => void
) {
  return function ask(
    summary: string,
    { edit, inquiry, step }: { edit?: TextChange; inquiry?: Inquiry; step?: number }
  ) {
    if (
      !active() ||
      run.controller.signal.aborted ||
      run.approval ||
      !summary ||
      summary.length > 4096
    ) {
      return Promise.resolve(false)
    }
    const id = randomUUID()
    publish(edit ? 'edit' : 'approval', summary, id, step)
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => expire(id), 5 * 60 * 1000)
      run.approval = { id, step, resolve, timer, edit, inquiry }
    })
  }
}

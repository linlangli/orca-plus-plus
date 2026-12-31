import type { Decision } from '../../protocol/questions'
import { QuestionForm } from './question-form'
import { Button } from '@/components/ui/button'
import { FileDiff, ShieldCheck, RotateCcw } from 'lucide-react'
import type { Session, Snapshot } from '../../protocol'
import type { ReviewTarget } from '../../protocol/edits'
import { recoveryDraft, recoverySteps } from '../../protocol/turn-recovery'
import { busy } from './session-state'

export function Approval({
  session,
  hostName,
  local,
  disabled,
  decide,
  review
}: {
  session: Session
  hostName: string
  local: boolean
  disabled: boolean
  decide: (id: string, allow: Decision) => void
  review: (target: ReviewTarget) => void
}) {
  const { runId, approvalText, approvalId, editApproval } = session
  if (!approvalId || !approvalText || !runId) {
    return null
  }
  if (session.questions?.length) {
    return (
      <QuestionForm
        key={approvalId}
        questions={session.questions}
        host={local ? '' : hostName}
        disabled={disabled}
        submit={(value) => decide(approvalId, value)}
      />
    )
  }
  return (
    <section className="mb-3 rounded-xl bg-muted p-4 text-sm">
      <strong className="flex items-center gap-2">
        <ShieldCheck className="size-4" />
        {local ? '等待你的确认' : '远程审批'} · {hostName}
      </strong>
      <pre className="my-3 max-h-[min(18vh,10rem)] overflow-auto font-mono text-2xs leading-5 whitespace-pre-wrap break-all">
        {approvalText}
      </pre>
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => decide(approvalId, false)}
        >
          拒绝
        </Button>
        {editApproval ? (
          <Button size="sm" disabled={disabled} onClick={() => review({ runId, approvalId })}>
            <FileDiff />
            审阅修改
          </Button>
        ) : (
          <Button size="sm" disabled={disabled} onClick={() => decide(approvalId, true)}>
            允许一次
          </Button>
        )}
      </div>
    </section>
  )
}

export function Recovery({
  session,
  events,
  restore,
  disabled
}: {
  session: Session
  events: Snapshot['events']
  restore: (text: string) => void
  disabled: boolean
}) {
  if (!session.runId || busy(session) || session.status === 'idle') {
    return null
  }
  const current = events.filter((e) => e.runId === session.runId)
  const sent = current.find((e) => e.type === 'user')
  if (!sent) {
    return null
  }
  const { unknown, recorded } = recoverySteps(current)
  const checkpoint = unknown.length
    ? `${unknown.length} 项待核对 · ${unknown.at(-1)}`
    : recorded.at(-1)
  const step = current.findLast(
    (e) => e.type === 'change' || e.type === 'decision' || e.type === 'tool'
  )
  const resume = step || current.some((e) => e.type === 'delta' || e.type === 'steer')
  return (
    <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
      <span className="max-w-full truncate" title={checkpoint ?? step?.text}>
        {checkpoint ?? (step ? `最后记录 · ${step.text.split('\n')[0]}` : '尚无工具执行记录')}
      </span>
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled}
        title={disabled ? '请先处理当前草稿' : '填入输入框，核对后再发送'}
        onClick={() => restore(resume ? recoveryDraft(current, sent.text) : sent.text)}
      >
        <RotateCcw />
        {resume ? '带上下文继续' : '重新编辑'}
      </Button>
    </div>
  )
}

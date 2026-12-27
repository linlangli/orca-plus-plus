import { redactString } from '../core/shared/observability/redactor'
import {
  sliceAtCodeUnitLimit,
  sliceTailAtCodeUnitLimit
} from '../core/shared/text/surrogate-safe-text-slice'
import type { Snapshot } from './index'

// Keep structured outcomes, never command lines, tool arguments, raw stdout or approvals.
export function toolEvidence(text: string) {
  if (text.startsWith('执行计划\n')) {
    const steps = text.split('\n').filter((line) => /^[›·] /u.test(line))
    return steps.length ? `未完成计划\n${steps.join('\n')}` : undefined
  }
  const line = text.split('\n', 1)[0]
  const state = line.match(/^(完成|失败|已拒绝|结束)(?: · 退出码 -?\d+)?(?= · |$)/u)
  if (state) {
    const totals = text.match(/\b\d+ (?:passed|failed|skipped)\b/gi)
    return ['工具结果', state[0], ...new Set(totals?.slice(0, 6))].join(' · ')
  }
  if (line.startsWith('执行命令 · ')) {
    return /\b(test|vitest|jest|pytest|mocha|playwright|testing|unittest)\b/i.test(line)
      ? '执行测试'
      : '执行命令'
  }
  const tool = line.match(/^(MCP|读取文件|读取|列出文件|搜索|文件变更|网页搜索|SKILL)(?: · |$)/u)
  return tool?.[1]
}

export function sanitize(text: string) {
  return redactString(text).replace(/data:[^,\s]{1,128};base64,[a-zA-Z0-9+/=]+/g, '[已省略附件]')
}

function excerpt(text: string, limit: number) {
  const safe = sanitize(text)
  if (safe.length <= limit) {
    return safe
  }
  const half = Math.floor((limit - 5) / 2)
  return `${sliceAtCodeUnitLimit(safe, half)}\n……\n${sliceTailAtCodeUnitLimit(safe, half)}`
}

const resume = '请继续上次中断的任务。先核对实际结果，跳过已完成的步骤，结果不明的操作先向我确认。'
export function recoveryDraft(current: Snapshot['events'], goal: string) {
  const notes: string[] = []
  const plan = current.findLast((e) => e.type === 'tool' && e.text.startsWith('执行计划\n'))
  const steps = plan && toolEvidence(plan.text)
  if (steps) {
    notes.push(excerpt(steps, 1200))
  }
  const changes = current.filter((e) => e.type === 'change').slice(-8)
  const results = current
    .filter((e) => e.type === 'tool' && /^(完成|失败|已拒绝|结束)(?: · |$)/u.test(e.text))
    .slice(-4)
  for (const event of [...changes, ...results].sort((a, b) => a.sequence - b.sequence)) {
    const label = event.type === 'change' ? event.text : toolEvidence(event.text)
    if (label) {
      notes.push(excerpt(label, 180))
    }
  }
  const additions = current
    .filter((e) => e.type === 'steer')
    .slice(-4)
    .map((e) => excerpt(e.text, 800))
  const detail = [
    additions.length ? `用户补充\n${additions.join('\n')}` : '',
    notes.length ? `操作记录（仅供核对）\n${notes.join('\n')}` : ''
  ]
    .filter(Boolean)
    .join('\n\n')
  const prefix = `${resume}\n\n任务目标\n`
  const target = goal.startsWith(prefix) ? goal.slice(prefix.length) : goal
  return (
    prefix +
    excerpt(target, 24000 - prefix.length - detail.length - 2) +
    (detail ? `\n\n${detail}` : '')
  )
}

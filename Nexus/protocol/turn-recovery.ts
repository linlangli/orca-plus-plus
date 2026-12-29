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
    const totals = text.match(/\b\d{1,8} (?:passed|failed|skipped)\b/gi)
    return ['工具结果', state[0], ...new Set(totals?.slice(0, 6))].join(' · ')
  }
  if (line === '执行命令' || line.startsWith('执行命令 · ')) {
    return /\b(test|vitest|jest|pytest|mocha|playwright|testing|unittest)\b/i.test(line)
      ? '执行测试'
      : '执行命令'
  }
  const tool = line.match(
    /^(项目工具|MCP|读取文件|读取|列出文件|搜索|文件变更|网页搜索|浏览器|SKILL|技能|修改文件|编辑文件|写入文件|创建文件|删除文件|Antigravity)(?: · |$)/u
  )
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

export function recoverySteps(current: Snapshot['events']) {
  const steps = new Map<number, { label: string; outcome?: string }>()
  for (const { type, toolStep, toolPhase, text } of current) {
    if (type !== 'tool' || !toolStep || toolPhase === 'output') {
      continue
    }
    const step = steps.get(toolStep) ?? { label: '工具操作' }
    if (toolPhase === 'started') {
      step.label = toolEvidence(text.split('\n', 1)[0]) ?? step.label
    } else if (toolPhase === 'completed') {
      const result = toolEvidence(text)?.replace(/^工具结果 · /u, '')
      step.outcome = result && /^(完成|失败|已拒绝)(?: · |$)/u.test(result) ? result : undefined
      steps.delete(toolStep)
    }
    steps.set(toolStep, step)
  }
  const unknown: string[] = []
  const recorded: string[] = []
  for (const [id, { label, outcome }] of steps) {
    const line = `步骤 ${id} · ${label} · ${outcome ?? '结果未确认'}`
    if (outcome) {
      recorded.push(line)
    } else {
      unknown.push(line)
    }
  }
  return { recorded, unknown }
}

const resume = '请继续上次中断的任务。先核对实际结果，跳过已完成的步骤，结果不明的操作先向我确认。'
export function recoveryDraft(current: Snapshot['events'], goal: string) {
  const notes: string[] = []
  const { recorded, unknown } = recoverySteps(current)
  if (unknown.length) {
    notes.push(`${unknown.length} 项操作未收到结果，请先核对，不要自动重试`, ...unknown.slice(-8))
  }
  const approval = current.findLast((e) => ['approval', 'edit', 'decision'].includes(e.type))
  if (approval && approval.type !== 'decision') {
    notes.push('上次审批未完成，需要重新确认权限')
  }
  notes.push(...recorded.slice(-8))
  const plan = current.findLast(
    (e) => e.type === 'tool' && !e.toolStep && e.text.startsWith('执行计划\n')
  )
  const steps = plan && toolEvidence(plan.text)
  if (steps) {
    notes.push(excerpt(steps, 1200))
  }
  const changes = current.filter((e) => e.type === 'change').slice(-8)
  const results = current
    .filter(
      (e) => e.type === 'tool' && !e.toolStep && /^(完成|失败|已拒绝|结束)(?: · |$)/u.test(e.text)
    )
    .slice(-4)
  for (const event of [...changes, ...results].sort((a, b) => a.sequence - b.sequence)) {
    const label = event.type === 'change' ? event.text : toolEvidence(event.text)
    if (label) {
      notes.push(excerpt(label, 180))
    }
  }
  const response = current
    .filter((e) => e.type === 'delta')
    .map((e) => e.text)
    .join('')
  if (response) {
    notes.push(
      `中断前的回复片段（不代表已执行）\n${sliceTailAtCodeUnitLimit(sanitize(response), 800)}`
    )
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

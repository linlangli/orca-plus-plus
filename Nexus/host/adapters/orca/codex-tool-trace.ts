import type { AgentInput } from './agent-input'
import {
  readRecord,
  readString,
  readTextContent
} from '../../../core/main/codex/app-server/codex-item-field-readers'
import { redactString, redactValue } from '../../../core/shared/observability/redactor'

type Item = Record<string, unknown>

function describeCommand(item: Item) {
  const action =
    Array.isArray(item.commandActions) && item.commandActions.length === 1
      ? readRecord(item.commandActions[0])
      : {}
  const command = redactString(readString(item, 'command') ?? '执行命令')
  const target =
    action.type === 'read'
      ? readString(action, 'name')
      : action.type === 'search'
        ? readString(action, 'query')
        : action.type === 'listFiles'
          ? readString(action, 'path')
          : undefined
  const verb =
    action.type === 'read'
      ? '读取文件'
      : action.type === 'search'
        ? '搜索'
        : action.type === 'listFiles'
          ? '列出文件'
          : '执行命令'
  const cwd = readString(item, 'cwd')
  return [
    `${verb} · ${target ? redactString(target) : command}`,
    target && command,
    cwd && `工作目录 · ${cwd}`
  ]
}

function result(item: Item, completed: boolean) {
  if (!completed) {
    return
  }
  const status =
    item.status === 'declined'
      ? '已拒绝'
      : item.status === 'failed' ||
          item.success === false ||
          (typeof item.exitCode === 'number' && item.exitCode !== 0)
        ? '失败'
        : item.status === 'completed'
          ? '完成'
          : '结束'
  const exitCode = typeof item.exitCode === 'number' ? `退出码 ${item.exitCode}` : null
  const ms =
    typeof item.durationMs === 'number'
      ? item.durationMs
      : typeof item.startedAtMs === 'number' && typeof item.completedAtMs === 'number'
        ? item.completedAtMs - item.startedAtMs
        : undefined
  return [
    status,
    exitCode,
    ms !== undefined && ms > 0 ? (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`) : null
  ]
    .filter(Boolean)
    .join(' · ')
}

export function toolTrace(item: Item, completed: boolean) {
  const state = result(item, completed)
  let parts: unknown[]
  switch (item.type) {
    case 'dynamicToolCall':
      parts = completed ? [state] : ['项目工具']
      break
    case 'commandExecution': {
      parts = completed ? [state, readString(item, 'aggregatedOutput')] : describeCommand(item)
      break
    }
    case 'mcpToolCall': {
      const name = [readString(item, 'server'), readString(item, 'tool')]
        .filter(Boolean)
        .join(' / ')
      parts = completed
        ? [
            state,
            readString(readRecord(item.error), 'message'),
            readTextContent(readRecord(item.result), 'content')
          ]
        : [`MCP · ${name}`, item.arguments && JSON.stringify(redactValue(item.arguments), null, 2)]
      break
    }
    case 'webSearch':
      parts = completed
        ? [state]
        : [
            `网页搜索 · ${readString(item, 'query') ?? ''}`,
            item.action && JSON.stringify(redactValue(item.action), null, 2)
          ]
      break
    case 'fileChange': {
      const paths = Array.isArray(item.changes)
        ? item.changes.map((c) => readString(readRecord(c), 'path')).filter(Boolean)
        : []
      parts = completed ? [state] : ['文件变更', ...paths]
      break
    }
    default:
      return
  }
  return redactString(parts.filter(Boolean).join('\n'))
}

export function planTrace(plan: unknown[]) {
  const steps = plan
    .map(readRecord)
    .map(
      (s) =>
        (s.status === 'completed' ? '✓ ' : s.status === 'inProgress' ? '› ' : '· ') +
        String(s.step ?? '')
    )
  return redactString(['执行计划', ...steps].join('\n'))
}

export function trackCodexTools(input: AgentInput) {
  const steps = new Map<string, number>()
  return {
    output(params: Item) {
      const id = readString(params, 'itemId')
      const step = id && steps.get(id)
      if (step && typeof params.delta === 'string') {
        input.previews?.append(step, params.delta)
      }
    },
    item(item: Item, completed: boolean) {
      const id = readString(item, 'id')
      const known = id ? steps.get(id) : undefined
      if (item.type === 'commandExecution' && completed && known) {
        const buffered = input.previews?.finish(known)
        if (!item.aggregatedOutput && buffered) {
          item = { ...item, aggregatedOutput: `[仅有实时输出片段]\n${buffered}` }
        }
      }
      const trace = toolTrace(item, completed)
      if (!trace) {
        return
      }
      if (!id) {
        return input.onEvent('tool', trace)
      }
      const step = known ?? steps.size + 1
      steps.set(id, step)
      if (item.type === 'commandExecution' && !completed) {
        input.previews?.start(step)
      }
      input.onEvent('tool', trace, { step, phase: completed ? 'completed' : 'started' })
    }
  }
}

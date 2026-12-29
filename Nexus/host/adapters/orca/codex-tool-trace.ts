import type { AgentInput } from './agent-input'
import {
  readRecord,
  readString,
  readTextContent
} from '../../../core/main/codex/app-server/codex-item-field-readers'
import { redactString, redactValue } from '../../../core/shared/observability/redactor'
import { toolWebSearchResults } from '../../../core/shared/native-chat/tools/web-search-results'
import { browserName } from '../../../protocol/browser'
import { extensionTool } from '../../domains/integration-catalog'
import { detailValue, projectOperation, projectOutcome } from '../../domains/tool-detail'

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
          !!readString(readRecord(item.error), 'message') ||
          (typeof item.exitCode === 'number' && item.exitCode !== 0)
        ? '失败'
        : item.status === 'completed' ||
            item.success === true ||
            (item.type === 'webSearch' && item.action)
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

function webDetails(item: Item) {
  const action = readRecord(item.action)
  const url = readString(action, 'url')
  const pattern = readString(action, 'pattern')
  const fields = []
  if (action.type === 'findInPage' || action.type === 'find_in_page') {
    const term = pattern || readString(item, 'query')
    if (term) {
      fields.push(`页内查找 · ${detailValue(term)}`)
    }
    if (url) {
      fields.push(`页面 · ${detailValue(url)}`)
    }
  } else if (action.type === 'openPage' || action.type === 'open_page') {
    const page = url || readString(item, 'query')
    if (page) {
      fields.push(`打开网页 · ${detailValue(page)}`)
    }
  } else {
    const queries = Array.isArray(action.queries) ? action.queries.slice(0, 32) : []
    const terms = [action.query, ...queries].filter(
      (q): q is string => typeof q === 'string' && !!q.trim()
    )
    if (!terms.length && typeof item.query === 'string' && item.query.trim()) {
      terms.push(item.query)
    }
    for (const query of new Set(terms.map((q) => detailValue(q)))) {
      fields.push(`搜索词 · ${query}`)
    }
  }
  for (const hit of toolWebSearchResults(item.results)) {
    const title = hit.title === hit.url ? '' : `${detailValue(hit.title)} · `
    fields.push(`结果 · ${title}${detailValue(hit.url)}`)
  }
  return fields
}

export function toolTrace(item: Item, completed: boolean) {
  const state = result(item, completed)
  let parts: unknown[]
  switch (item.type) {
    case 'dynamicToolCall': {
      const tool = readString(item, 'tool')
      if (!completed) {
        return tool ? projectOperation(tool, item.arguments) : '项目工具'
      }
      const output =
        readString(readRecord(item.error), 'message') ?? readTextContent(item, 'contentItems')
      const ok = state?.startsWith('完成')
      parts = [
        state,
        tool && output && (ok || state?.startsWith('失败')) && projectOutcome(tool, !!ok, output)
      ]
      break
    }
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
      parts = [completed ? state : '网页搜索', ...webDetails(item)]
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
  function stepFor(id: string) {
    const step = steps.get(id) ?? steps.size + 1
    steps.set(id, step)
    return step
  }
  return {
    step(id: unknown) {
      return typeof id === 'string' && id ? stepFor(id) : undefined
    },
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
      // Nexus records the actual skill or MCP call under the same id as the Codex wrapper.
      if (
        item.type === 'dynamicToolCall' &&
        ((item.tool === extensionTool.name && input.extension) ||
          (item.tool === browserName && input.browser)) &&
        id &&
        (!completed || known)
      ) {
        return
      }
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
      const step = stepFor(id)
      if (!known && completed && (item.type === 'webSearch' || item.type === 'dynamicToolCall')) {
        const start = item.type === 'webSearch' ? '网页搜索' : toolTrace(item, false)
        if (start) {
          input.onEvent('tool', start, { step, phase: 'started' })
        }
      }
      if (item.type === 'commandExecution' && !completed) {
        input.previews?.start(step)
      }
      input.onEvent('tool', trace, { step, phase: completed ? 'completed' : 'started' })
    }
  }
}

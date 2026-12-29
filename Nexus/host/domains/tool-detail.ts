import { readRecord, readString } from '../../core/main/codex/app-server/codex-item-field-readers'
import { redactValue } from '../../core/shared/observability/redactor'
import { sliceAtCodeUnitLimit } from '../../core/shared/text/surrogate-safe-text-slice'
import { sanitize } from '../../protocol/turn-recovery'
import { extensionTool } from './integration-catalog'

export function detailValue(value: string, limit = 2048) {
  const safe = sanitize(value)
    .replace(/[\r\n\u2028\u2029]+/g, ' ')
    .trim()
  return safe.length > limit ? `${sliceAtCodeUnitLimit(safe, limit)}…` : safe
}

export function argumentText(value: unknown) {
  try {
    const data = typeof value === 'string' ? JSON.parse(value) : value
    return detailValue(JSON.stringify(redactValue(data)) ?? '', 4000)
  } catch {
    return '参数未能解析'
  }
}

const fileTools = new Map([
  ['nexus_read_file', '读取文件'],
  ['nexus_create_file', '创建文件'],
  ['nexus_edit_file', '修改文件'],
  ['nexus_delete_file', '删除文件']
])

export function mcpOperation(resource: string, tool: string, params?: unknown) {
  const label = `MCP · ${detailValue(resource)} / ${detailValue(tool)}`
  return params === undefined
    ? `${label}\n操作 · 查看参数定义`
    : `${label}\n操作 · 调用工具\n参数 · ${argumentText(params)}`
}

export function projectOperation(name: string, raw: unknown) {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch {
      return `项目工具 · ${detailValue(name)}\n参数 · 参数未能解析`
    }
  }
  const args = readRecord(raw)
  const action = fileTools.get(name)
  const target = readString(args, 'path')
  if (name === extensionTool.name) {
    const resource = readString(args, 'resource')
    const tool = readString(args, 'tool')
    if (resource && args.tool === '') {
      return `技能 · /${detailValue(resource)}\n操作 · 请求加载 SKILL.md 指令`
    }
    if (resource && tool) {
      return mcpOperation(resource, tool, args.json === '' ? undefined : args.json)
    }
    return `项目工具 · ${name}\n操作 · 访问扩展`
  }
  if (!action) {
    return [`项目工具 · ${detailValue(name)}`, raw && `参数 · ${argumentText(raw)}`]
      .filter(Boolean)
      .join('\n')
  }
  const lines = [`项目工具 · ${action}`, `工具 · ${name}`]
  if (target) {
    lines.push(`文件 · ${detailValue(target)}`)
  }
  if (
    name === 'nexus_edit_file' &&
    typeof args.old_text === 'string' &&
    typeof args.new_text === 'string'
  ) {
    lines.push(`替换 · ${args.old_text.length} 字符 → ${args.new_text.length} 字符`)
  } else if (name === 'nexus_create_file' && typeof args.content === 'string') {
    lines.push(`写入 · ${args.content.length} 字符`)
  }
  return lines.join('\n')
}

export function projectOutcome(name: string, ok: boolean, text: string) {
  if (!ok) {
    return text && `错误 · ${detailValue(text)}`
  }
  if (name === 'nexus_read_file') {
    return `读取 · ${Buffer.byteLength(text)} 字节`
  }
  if (fileTools.has(name) && text === 'Edit applied and verified.') {
    return '结果 · 变更已写入并核对'
  }
  return name !== extensionTool.name && text ? `返回 · ${detailValue(text)}` : ''
}

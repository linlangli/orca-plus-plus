import { args, catalogPrompt, extensionTool } from './integration-catalog'
import { join } from 'node:path'
import { z } from 'zod'
import { redactString } from '../../core/shared/observability/redactor'
import { argumentText, detailValue, mcpOperation, projectOperation } from './tool-detail'
import { readTextContent } from '../../core/main/codex/app-server/codex-item-field-readers'
import type { Entry } from './integrations'
import { withServer } from './mcp-client'
import type { AgentInput } from '../adapters/orca/agent-input'
export function integrationRuntime(
  all: Entry[],
  entries: Entry[],
  lookup: (id: string) => Entry | undefined,
  record: (e: Entry, start: number, ok: boolean, content: string[]) => void,
  prompt: string,
  signal: AbortSignal,
  emit: AgentInput['onEvent'],
  approve: AgentInput['approve'],
  mcp: boolean
) {
  function trace(step?: number) {
    const start = Date.now()
    return {
      started: false,
      begin(text: string) {
        this.started = true
        emit('tool', text, step ? { step, phase: 'started' } : undefined)
      },
      end(status: string, detail?: string) {
        const ms = Date.now() - start
        const label = ms ? `${status} · ${ms} ms` : status
        emit(
          'tool',
          detail ? `${label}\n${detail}` : label,
          step ? { step, phase: 'completed' } : undefined
        )
      }
    }
  }
  const loadSkill = (e: Entry, call?: ReturnType<typeof trace>) => {
    const log = call ?? trace()
    const remote = e.source.startsWith('https://')
    const parameters =
      !call && prompt.startsWith(`/${e.name}`) && prompt.slice(e.name.length + 1).trim()
    log.begin(
      [
        `技能 · /${detailValue(e.name)}`,
        '操作 · 加载 SKILL.md 指令',
        `触发 · ${call ? 'Agent 按需调用' : '用户指定'}`,
        parameters && `参数 · ${detailValue(parameters, 500)}`,
        e.description && `说明 · ${detailValue(e.description, 500)}`,
        `来源 · ${detailValue(remote ? e.source : join(e.source, 'SKILL.md'))}`
      ]
        .filter(Boolean)
        .join('\n')
    )
    const text = remote ? e.body || '' : `技能目录 ${JSON.stringify(e.source)}\n${e.body || ''}`
    record(e, Date.now(), true, [text])
    log.end('完成', `已加载 · ${e.body?.length ?? 0} 字符`)
    return text
  }
  const prefix = catalogPrompt(all, entries, prompt, mcp, loadSkill)
  const invoke: AgentInput['extension'] = async (_, raw, step) => {
    const log = trace(step)
    try {
      const a = args.parse(raw)
      const ref = entries.find((e) => e.name === a.resource)
      if (!ref || signal.aborted) {
        throw new Error('工具不可用')
      }
      const e = lookup(ref.id)
      if (!e) {
        throw new Error('工具不可用')
      }
      if (e.body) {
        return { success: true, text: loadSkill(e, log) }
      }
      const tool = e.tools.find((t) => t.name === a.tool)
      if (!e.server || !tool || tool.permission === 'deny') {
        throw new Error('工具不可用')
      }
      if (!a.json) {
        log.begin(mcpOperation(e.name, tool.name))
        log.end('完成', `定义 · ${argumentText(tool.schema)}`)
        return { success: true, text: tool.schema }
      }
      const params = z.record(z.string(), z.unknown()).parse(JSON.parse(a.json))
      const summary = redactString(`MCP · ${e.name} / ${tool.name}\n${JSON.stringify(params)}`)
      log.begin(mcpOperation(e.name, tool.name, params))
      if (tool.permission === 'ask' && !(await approve(summary, step))) {
        log.end('已拒绝')
        return { success: false, text: 'Denied. Do not retry.' }
      }
      const current = lookup(e.id)
      if (
        !current ||
        JSON.stringify(current.server) !== JSON.stringify(e.server) ||
        !current.tools.some(
          (v) =>
            v.name === tool.name && v.schema === tool.schema && v.permission === tool.permission
        )
      ) {
        throw new Error('工具不可用')
      }
      const start = Date.now()
      let ok = false
      let text = 'Tool unavailable or invalid arguments.'
      try {
        const timeout = AbortSignal.any([signal, AbortSignal.timeout(60000)])
        const result = await withServer(e.server, timeout, (client) =>
          client.callTool({ name: tool.name, arguments: params }, undefined, { signal: timeout })
        )
        ok = !result.isError
        text = redactString(
          JSON.stringify(result.content ?? result.structuredContent ?? '').slice(0, 32000)
        )
        const output = readTextContent(result, 'content')
        const detail = output
          ? detailValue(output, 6000)
          : result.structuredContent
            ? argumentText(result.structuredContent)
            : '无文本内容'
        log.end(ok ? '完成' : '失败', `${ok ? '返回' : '错误'} · ${detail}`)
        return { success: ok, text }
      } finally {
        record(e, start, ok, [a.json, text])
      }
    } catch {
      if (!log.started) {
        log.begin(projectOperation(extensionTool.name, raw))
      }
      log.end('失败', '错误 · 工具不可用、参数无效或请求失败')
      return { success: false, text: 'Tool unavailable or invalid arguments.' }
    }
  }
  return {
    invoke:
      mcp && entries.some((e) => e.body || e.tools.some((t) => t.permission !== 'deny'))
        ? invoke
        : undefined,
    prefix
  }
}

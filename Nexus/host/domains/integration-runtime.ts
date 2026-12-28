import { args, catalogPrompt } from './integration-catalog'
import { z } from 'zod'
import { redactString } from '../../core/shared/observability/redactor'
import type { ProjectTool } from './project-tools'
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
  const loadSkill = (e: Entry) => {
    emit('tool', `技能 · /${e.name}`)
    const text = e.source.startsWith('https://')
      ? e.body || ''
      : `技能目录 ${JSON.stringify(e.source)}\n${e.body || ''}`
    record(e, Date.now(), true, [text])
    emit('tool', '完成')
    return text
  }
  const prefix = catalogPrompt(all, entries, prompt, mcp, loadSkill)
  const invoke: ProjectTool = async (_, raw) => {
    let started = false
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
        return { success: true, text: loadSkill(e) }
      }
      const tool = e.tools.find((t) => t.name === a.tool)
      if (!e.server || !tool || tool.permission === 'deny') {
        throw new Error('工具不可用')
      }
      if (!a.json) {
        return { success: true, text: tool.schema }
      }
      const params = z.record(z.string(), z.unknown()).parse(JSON.parse(a.json))
      const summary = redactString(`MCP · ${e.name} / ${tool.name}\n${JSON.stringify(params)}`)
      emit('tool', summary)
      started = true
      if (tool.permission === 'ask' && !(await approve(summary))) {
        emit('tool', '已拒绝')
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
        emit('tool', `${ok ? '完成' : '失败'} · ${Date.now() - start} ms\n${text.slice(0, 6000)}`)
        return { success: ok, text }
      } finally {
        record(e, start, ok, [a.json, text])
      }
    } catch {
      if (started) {
        emit('tool', '失败 · 工具不可用或请求失败')
      }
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

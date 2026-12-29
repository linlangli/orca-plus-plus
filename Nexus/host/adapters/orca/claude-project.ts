import { runProcess } from '../../../core/packages/process-host/src/run-process'
import { z } from 'zod'
import { readRecord } from '../../../core/main/codex/app-server/codex-item-field-readers'
import { redactString } from '../../../core/shared/observability/redactor'
import { fileQuery } from '../../../protocol/files'
import { inspectFiles } from '../../domains/files'
import { checkRoot } from '../../domains/guarded-file'
import { browserTool } from '../../domains/browser-actions'
import { extensionTool } from '../../domains/integration-catalog'
import { projectTools } from '../../domains/project-tools'
import { projectOperation, projectOutcome } from '../../domains/tool-detail'
import type { AgentInput } from './codex'
import { codexEnvironment } from './codex-stdio'

const commandSchema = z.strictObject({ command: z.string().min(1).max(3600) })
const browseSchema = z.strictObject({
  kind: z.enum(['list', 'search', 'changes', 'diff']),
  path: z.string().optional(),
  query: z.string().optional()
})
const browse = {
  name: 'browse',
  description:
    'Inspect this workspace. List a relative directory, search by filename, list Git changes or get the diff of a relative path. Omit path to list the root.',
  inputSchema: z.toJSONSchema(browseSchema, { target: 'draft-7' })
}
const windows = process.platform === 'win32'
const shell = {
  name: 'run_command',
  description: `Execute a ${windows ? 'PowerShell' : 'POSIX sh'} command in the project root. Use file tools for edits. Do not retry denied commands. Timeout 120s.`,
  inputSchema: z.toJSONSchema(commandSchema, { target: 'draft-7' })
}

function reply(text: string, ok = true) {
  return { content: [{ type: 'text', text: text || '(empty)' }], isError: !ok }
}

async function execute(input: AgentInput, args: unknown, step: number) {
  const { command } = commandSchema.parse(args)
  if (
    !command.trim() ||
    /[\p{Cf}\p{Cc}]/u.test(command.replace(/[\n\t]/g, '')) ||
    redactString(command) !== command
  ) {
    return reply('Command rejected: remove hidden characters or credentials.', false)
  }
  const cwd = input.cwd
  input.onEvent('tool', `执行命令 · ${command}\n工作目录 · ${cwd}`, { step, phase: 'started' })
  if (
    !input.fullAccess &&
    !(await input.approve(
      `允许 Claude Code 在执行主机上执行这条命令一次？\n${cwd}\n${command}`,
      step
    ))
  ) {
    input.onEvent('tool', '已拒绝', { step, phase: 'completed' })
    return reply('Command declined. Do not retry.', false)
  }
  await checkRoot(cwd)
  input.signal.throwIfAborted()
  const env = codexEnvironment(input.home)
  delete env.CODEX_HOME
  const start = Date.now()
  const result = await runProcess({
    program: windows ? 'powershell.exe' : '/bin/sh',
    args: windows ? ['-NoProfile', '-NonInteractive', '-Command', command] : ['-c', command],
    cwd,
    env,
    timeoutMs: 120000,
    signal: input.signal,
    detached: !windows,
    terminationBarrier: windows ? true : 'wait-for-posix-group',
    maxOutputBytes: 64 * 1024
  })
  input.signal.throwIfAborted()
  const ok = result.code === 0 && !result.timedOut
  const status = result.timedOut ? '超时' : `退出码 ${result.code ?? result.signal}`
  const output = redactString(
    [
      `${ok ? '完成' : '失败'} · ${status} · ${Date.now() - start} ms`,
      result.stdout,
      result.stderr,
      result.outputTruncated ? '输出已截断' : ''
    ]
      .filter(Boolean)
      .join('\n')
  )
  input.onEvent('tool', output, { step, phase: 'completed' })
  return reply(output, ok)
}

export function claudeProject(input: AgentInput, nextStep: () => number) {
  const integrations = [
    ...(input.extension ? [extensionTool] : []),
    ...(input.browser ? [browserTool] : [])
  ]
  const tools = input.chat
    ? integrations
    : [
        ...integrations,
        browse,
        ...projectTools
          .filter((t) => !input.readOnly || t.name === 'nexus_read_file')
          .map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
        ...(input.readOnly ? [] : [shell])
      ]
  const seen = new Set<unknown>()
  let queue = Promise.resolve()
  async function call(params: Record<string, unknown>) {
    const name = params.name
    const step = nextStep()
    const handler =
      name === browserTool.name
        ? input.browser
        : name === extensionTool.name
          ? input.extension
          : undefined
    if (handler && typeof name === 'string' && !input.signal.aborted) {
      const result = await handler(name, params.arguments, step)
      return reply(result.text, result.success)
    }
    if (
      input.signal.aborted ||
      input.chat ||
      !input.tool ||
      typeof name !== 'string' ||
      !tools.some((t) => t.name === name)
    ) {
      return reply('Tool unavailable in this session.', false)
    }
    try {
      const start = Date.now()
      const args = params.arguments
      await checkRoot(input.cwd)
      input.signal.throwIfAborted()
      if (name === shell.name) {
        return await execute(input, args, step)
      }
      if (name === browse.name) {
        const query = fileQuery.parse(browseSchema.parse(args))
        const label =
          query.kind === 'list'
            ? `列出文件 · ${query.path ?? '.'}`
            : query.kind === 'search'
              ? `搜索 · ${query.query}`
              : query.kind === 'diff'
                ? `文件变更 · ${query.path}`
                : '文件变更 · Git'
        input.onEvent('tool', redactString(label), { step, phase: 'started' })
        const output = await inspectFiles(input.cwd, query)
        input.onEvent('tool', `完成 · ${Date.now() - start} ms`, { step, phase: 'completed' })
        return reply(JSON.stringify(output))
      }
      input.onEvent('tool', projectOperation(name, args), { step, phase: 'started' })
      const result = await input.tool(name, args, step)
      const status = `${result.success ? '完成' : '失败'} · ${Date.now() - start} ms`
      const info = projectOutcome(name, result.success, result.text)
      input.onEvent('tool', [status, info].filter(Boolean).join('\n'), { step, phase: 'completed' })
      return reply(result.text, result.success)
    } catch {
      input.onEvent('tool', '失败 · 无法完成项目操作', { step, phase: 'completed' })
      return reply('Operation failed. Check workspace, path and arguments.', false)
    }
  }
  async function rpc(message: Record<string, unknown>) {
    const { id, method } = message
    const params = readRecord(message.params)
    const base = { jsonrpc: '2.0', id }
    if (id === undefined) {
      return
    }
    if (method === 'initialize') {
      return {
        ...base,
        result: {
          protocolVersion: params.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'nexus', version: '1.0.0' }
        }
      }
    }
    if (method === 'tools/list') {
      return { ...base, result: { tools } }
    }
    if (method === 'ping') {
      return { ...base, result: {} }
    }
    if (method !== 'tools/call' || seen.has(id)) {
      return { ...base, error: { code: -32601, message: 'Unsupported or duplicate request' } }
    }
    seen.add(id)
    const task = queue.then(() => call(params))
    queue = task.then(() => {})
    return { ...base, result: await task }
  }
  return { rpc, drain: () => queue }
}

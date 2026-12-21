import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { runProcess } from '@orca/process-host'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import { relayThreadModels } from './relay-models'

// /models supplies IDs only. Never take instructions or tool capabilities from the relay.
function relayModel(slug: string) {
  return {
    slug,
    display_name: slug,
    supported_reasoning_levels: [],
    shell_type: 'unified_exec',
    visibility: 'list',
    supported_in_api: true,
    priority: 200,
    support_verbosity: false,
    truncation_policy: { mode: 'tokens', limit: 10000 },
    experimental_supported_tools: [],
    base_instructions:
      'You are Codex, a coding agent working with the user in their workspace. Follow the project instructions, preserve user changes, and use the available tools to complete and verify the task.',
    input_modalities: ['text']
  }
}

export async function relayModelCatalog(
  home: string,
  id: string,
  launch: {
    model?: string
    command?: string
    prefixArgs?: readonly string[]
    env?: Record<string, string>
    cwd: string
  },
  signal?: AbortSignal
): Promise<string | null> {
  if (!launch.command || signal?.aborted) {
    return null
  }
  const ids = await relayThreadModels(id, launch.model)
  if (!ids.length || signal?.aborted) {
    return null
  }
  // model_catalog_json replaces the entire catalog, including Codex's built-in models.
  const result = await runProcess({
    program: launch.command,
    args: [...(launch.prefixArgs ?? []), 'debug', 'models', '--bundled'],
    cwd: launch.cwd,
    env: launch.env,
    signal,
    timeoutMs: 5000,
    maxOutputBytes: 8 * 1024 * 1024
  })
  if (result.code !== 0 || result.timedOut || signal?.aborted) {
    return null
  }
  const { models }: { models: { slug: string }[] } = JSON.parse(result.stdout)
  if (!Array.isArray(models) || !models.length || models.some((m) => typeof m?.slug !== 'string')) {
    return null
  }
  const known = new Set(models.map((m) => m.slug))
  const extra = ids.filter((id) => !known.has(id))
  if (!extra.length) {
    return null
  }
  const payload = JSON.stringify({ models: [...models, ...extra.map(relayModel)] })
  // Simultaneous resumes can have different selected models before the first probe.
  const digest = createHash('sha256').update(payload).digest('hex')
  const path = join(home, `orca-models-${digest}.json`)
  await writeFileDurable(durableWriteTempPath(path), path, payload, 0o600)
  return path
}

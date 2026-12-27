import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, basename } from 'node:path'
import { z } from 'zod'
import { server, type IntegrationView, type ServerConfig } from '../../protocol/integrations'
import { storage } from '../adapters/orca/storage-location'
import type { Database } from '../adapters/orca/runtime'
import { transaction } from '../storage/transaction'
import { serverEntry, skillEntry } from './integration-entry'
import type { Entry } from './integrations'
import { discover } from './mcp-client'

const variables = z.record(z.string(), z.string())
const orcaServer = z.strictObject({
  id: z.string().optional(),
  plugin: z.unknown().optional(),
  name: z.string(),
  command: z.string().optional(),
  url: z.string().optional(),
  args: z.array(z.string()).default([]),
  env: variables.optional(),
  headers: variables.optional(),
  enabled: z.boolean().optional(),
  disabled: z.boolean().optional(),
  workspaces: z.unknown().optional(),
  agentsOff: z.array(z.string()).optional(),

  transport: z.enum(['http', 'command', 'stdio']).optional()
})
function convert(raw: unknown) {
  const s = orcaServer.parse(raw)
  const config: ServerConfig = server.parse({
    name: s.name,
    transport: s.url ? 'http' : 'stdio',
    address: s.url || s.command,
    args: s.args,
    token: ''
  })
  if (s.url) {
    const url = new URL(s.url)
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !['http:', 'https:'].includes(url.protocol)
    ) {
      throw new Error('无效地址')
    }
    config.headers = s.headers
  } else {
    const bin = basename(config.address).toLowerCase()
    const env: Record<string, string> = {}
    if (/^npx(\.cmd)?$/.test(bin)) {
      env.npm_config_cache = join(homedir(), '.npm')
      env.npm_config_prefer_offline = 'true'
    }
    if (/^uvx(\.exe)?$/.test(bin)) {
      env.UV_CACHE_DIR = join(homedir(), '.cache', 'uv')
    }
    config.env = { ...env, ...s.env }
  }
  return {
    config,
    restricted: !!(s.workspaces || s.agentsOff?.length || s.disabled || s.enabled === false)
  }
}
async function servers(notes: string[]): Promise<unknown[]> {
  const dir = storage()
  if (!dir) {
    notes.push('未找到 Orca 配置目录')
    return []
  }
  try {
    return z
      .object({ servers: z.array(z.unknown()) })
      .parse(
        JSON.parse(await readFile(join(dir, 'mcp-servers', '.orca', 'bot-tools.json'), 'utf8'))
      ).servers
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      notes.push('无法读取 Orca MCP 配置')
    }
    return []
  }
}
async function skills(notes: string[]) {
  const rows: Entry[] = []
  for (const folder of ['.agents', '.codex', '.claude', '.gemini', '.cursor', '.config/opencode']) {
    const dir = join(homedir(), folder, 'skills')
    const files = await readdir(dir, { withFileTypes: true }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') {
          notes.push(`${folder} 技能目录无法读取`)
        }
        return []
      }
    )
    for (const file of files) {
      if (file.name.startsWith('.') || (!file.isDirectory() && !file.isSymbolicLink())) {
        continue
      }
      const path = join(dir, file.name)
      try {
        if (file.isSymbolicLink()) {
          await stat(path)
        }
        if (
          !(await stat(join(path, 'SKILL.md')).catch((error: NodeJS.ErrnoException) => {
            if (error.code === 'ENOENT') {
              return null
            }
            throw error
          }))
        ) {
          continue
        }
        rows.push(await skillEntry(path))
      } catch {
        notes.push(`${file.name} 已跳过，请检查链接或 SKILL.md`)
      }
    }
  }
  return rows
}
function key(e: Entry) {
  return e.name.toLowerCase()
}
export async function importOrcaIntegrations(
  db: Database,
  all: () => Entry[],
  save: (entry: Entry) => void
) {
  const report: NonNullable<IntegrationView['report']> = {
    skills: 0,
    servers: 0,
    existing: 0,
    notes: []
  }
  const seen = new Set<string>()
  const existing = new Set(all().map(key))
  const rows: Entry[] = []
  function add(e: Entry) {
    const id = key(e)
    if (seen.has(id)) {
      return false
    }
    seen.add(id)
    if (existing.has(id)) {
      report.existing++
      return false
    }
    rows.push(e)
    return true
  }
  for (const row of await skills(report.notes)) {
    add(row)
  }
  const jobs: (() => Promise<void>)[] = []
  for (const raw of await servers(report.notes)) {
    try {
      const { config, restricted } = convert(raw)
      const e = serverEntry(config)
      if (!add(e)) {
        continue
      }
      if (restricted) {
        e.enabled = false
        report.notes.push(`${e.name} 保持停用，请确认适用范围后刷新并启用`)
        continue
      }
      jobs.push(async () => {
        try {
          e.tools = await discover(config)
        } catch {
          e.enabled = false
          e.failed = true
          report.notes.push(`${e.name} 连接失败，已停用。请检查配置后刷新`)
        }
      })
    } catch {
      const name = z.object({ name: z.string() }).safeParse(raw).data?.name
      report.notes.push(`${name || 'MCP'} 配置或凭据不兼容，已跳过`)
    }
  }
  while (jobs.length) {
    await Promise.all(jobs.splice(0, 5).map((job) => job()))
  }
  return transaction(db, () => {
    const current = new Set(all().map(key))
    for (const e of rows) {
      if (current.has(key(e))) {
        report.existing++
        continue
      }
      save(e)
      if (e.kind === 'skill') {
        report.skills++
      } else {
        report.servers++
      }
    }
    report.notes = [...new Set(report.notes)]
    return report
  })
}

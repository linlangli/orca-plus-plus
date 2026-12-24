import { stat } from 'node:fs/promises'
import { setImmediate } from 'node:timers/promises'
import type { ToolUsage } from '../../shared/diagnostics/tool-usage'
import Database from '../sqlite/sync-database'

type Call = {
  name?: string
  input?: { path?: string; file_path?: string; command?: string; skill?: string }
  mcpIdentity?: { server?: string; tool?: string }
  state?: string
  output?: { byteLength?: number; head?: string }
}

function skillNames({ name, input }: Call): string[] {
  if (!input) {
    return []
  }
  if (name?.toLowerCase() === 'skill' && typeof input.skill === 'string') {
    return [input.skill]
  }
  const path = input.path ?? input.file_path
  const command = input.command
  if (typeof path === 'string' && /^(read|read_file)$/i.test(name ?? '')) {
    const match = path.match(/(?:^|[/\\])([^/\\]+)[/\\]SKILL\.md$/i)
    return match ? [match[1]] : []
  }
  if (
    !/^(shell|bash|exec_command)$/i.test(name ?? '') ||
    typeof command !== 'string' ||
    !command.includes('SKILL.md')
  ) {
    return []
  }
  const names = new Set<string>()
  for (const part of command.split(/[;|&\n]/)) {
    if (!/^\s*(?:cat|head|tail|sed|less|more|Get-Content)\s/i.test(part)) {
      continue
    }
    for (const match of part.matchAll(/[/\\]([\w.-]+)[/\\]SKILL\.md(?=$|[\s"'])/gi)) {
      names.add(match[1])
    }
  }
  return [...names]
}

function collect(rows: Map<string, ToolUsage>, json: string) {
  const { body, observedAt }: { body: Call; observedAt: number } = JSON.parse(json)
  const { server, tool } = body.mcpIdentity ?? {}
  const fallback = body.name?.match(/^mcp__([\w.-]+?)__(.+)$/)
  const host = server || fallback?.[1] || ''
  const names = host ? [tool || fallback?.[2] || body.name] : skillNames(body)
  if (!names.length) {
    return
  }
  const input = Buffer.byteLength(JSON.stringify(body.input ?? {}))
  const output = body.output?.byteLength ?? Buffer.byteLength(body.output?.head ?? '')
  for (const name of names) {
    if (!name) {
      continue
    }
    const key = JSON.stringify([host, name])
    const row: ToolUsage = rows.get(key) ?? {
      kind: host ? 'mcp' : 'skill',
      server: host,
      name,
      calls: 0,
      failed: 0,
      input: 0,
      output: 0,
      last: 0
    }
    row.calls++
    if (body.state === 'failed') {
      row.failed++
    }
    row.input += input / names.length
    row.output += output / names.length
    row.last = Math.max(row.last, observedAt)
    rows.set(key, row)
  }
}

export async function readToolUsage(path: string): Promise<ToolUsage[]> {
  if (
    !(await stat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') {
        throw error
      }
      return null
    }))
  ) {
    return []
  }
  const db = new Database(path, { readonly: true, timeout: 250 })
  try {
    const rows = new Map<string, ToolUsage>()
    const end = Number(db.prepare('SELECT max(rowid) AS tip FROM journal_items').get()?.tip)
    const page =
      db.prepare(`SELECT rowid AS cursor, CASE WHEN kind='tool-call' AND hidden=0 THEN payload_json END AS payload
      FROM journal_items WHERE rowid > ? AND rowid <= ? ORDER BY rowid LIMIT 64`)
    let cursor = 0
    while (cursor < end) {
      const batch = page.all(cursor, end)
      if (!batch.length) {
        break
      }
      for (const item of batch) {
        cursor = Number(item.cursor)
        if (typeof item.payload === 'string') {
          collect(rows, item.payload)
        }
      }
      await setImmediate()
    }
    return [...rows.values()].map((row) => ({
      ...row,
      input: Math.ceil(row.input / 4),
      output: Math.ceil(row.output / 4)
    }))
  } finally {
    db.close()
  }
}

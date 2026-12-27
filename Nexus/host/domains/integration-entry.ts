import { randomUUID } from 'node:crypto'
import type { Entry } from './integrations'
import type { ServerConfig } from '../../protocol/integrations'
import { readSkill } from './skill-source'
function defaults() {
  const base = {
    id: randomUUID(),
    scope: 'global',
    history: {},
    calls: 0,
    duration: 0,
    failed: false,
    enabled: true,
    bots: [],
    off: []
  }
  return base
}
export async function skillEntry(source: string): Promise<Entry> {
  return { ...defaults(), kind: 'skill', source, tools: [], ...(await readSkill(source)) }
}
export function serverEntry(server: ServerConfig): Entry {
  return {
    ...defaults(),
    kind: 'mcp',
    name: server.name,
    source: server.address,
    server,
    description: server.transport === 'http' ? 'HTTP' : 'stdio',
    tools: [],
    files: []
  }
}

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { ChildStdioMcpTransport } from '../../core/main/mcp-servers/child-stdio-mcp-transport'
import { spawnProcess } from '../../core/packages/process-host/src/run-process'
import { forceTerminateProcessTree } from '../../core/packages/process-host/src/process-tree-termination'
import { codexEnvironment } from '../adapters/orca/codex-stdio'
import { privateDirectory } from '../bootstrap/private-directory'
import type { ServerConfig } from '../../protocol/integrations'
import { join } from 'node:path'
import { root } from '../../client/local'
export async function withServer<T>(
  config: ServerConfig,
  signal: AbortSignal,
  task: (client: Client) => Promise<T>
) {
  const client = new Client({ name: 'Nexus', version: '1.0' })
  const stop = () => {
    void client.close().catch(() => {})
  }
  let kill: (() => Promise<unknown>) | undefined
  try {
    signal.throwIfAborted()
    const connect = () => {
      if (config.transport === 'http') {
        const url = new URL(config.address)
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
          throw new Error('请检查服务器地址')
        }
        return new StreamableHTTPClientTransport(url, {
          requestInit: {
            redirect: 'error',
            headers: {
              ...config.headers,
              ...(config.token ? { Authorization: `Bearer ${config.token}` } : {})
            }
          }
        })
      }
      const cwd = join(root, 'mcp')
      privateDirectory(cwd)
      const child = spawnProcess({
        program: config.address,
        args: config.args,
        cwd,
        env: { ...codexEnvironment(cwd), ...config.env },
        stdio: 'pipe',
        detached: process.platform !== 'win32'
      })
      child.stderr.resume()
      child.on('error', stop)
      kill = () => forceTerminateProcessTree(child)
      return new ChildStdioMcpTransport(child)
    }
    signal.addEventListener('abort', stop, { once: true })
    await client.connect(connect(), { timeout: 12000, signal })
    return await task(client)
  } catch {
    throw new Error('MCP 请求失败，请检查服务器、参数和授权。')
  } finally {
    signal.removeEventListener('abort', stop)
    await client.close().catch(() => {})
    await kill?.().catch(() => {})
  }
}
export function discover(config: ServerConfig) {
  const signal = AbortSignal.timeout(20000)
  return withServer(config, signal, async (client) => {
    const tools: { name: string; description: string; schema: string; permission: 'ask' }[] = []
    let cursor: string | undefined
    do {
      const page = await client.listTools({ cursor }, { signal })
      for (const t of page.tools) {
        if (
          tools.length >= 128 ||
          t.name.length > 100 ||
          !t.name ||
          tools.some((v) => v.name === t.name)
        ) {
          throw new Error('无效的来源或格式')
        }
        tools.push({
          name: t.name,
          description: (t.description || '').slice(0, 400),
          schema: JSON.stringify(t.inputSchema).slice(0, 5000),
          permission: 'ask' as const
        })
      }
      cursor = page.nextCursor
    } while (cursor)
    return tools
  })
}

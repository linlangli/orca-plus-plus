import { session } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { root } from '../../client/local'
import { proxyAction } from '../../protocol/profiles'

function address(raw: string) {
  const input = raw.trim()
  const url = URL.parse(input.includes('://') ? input : `http://${input}`)
  if (
    !url ||
    !url.hostname ||
    !['http:', 'https:', 'socks5:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !['', '/'].includes(url.pathname)
  ) {
    throw new Error('请输入 HTTP、HTTPS 或 SOCKS5 代理地址，不能包含密码或路径。')
  }
  return `${url.protocol}//${url.host}`
}

let testing = false
async function probe(url: string) {
  if (testing) {
    throw new Error('正在测试连接')
  }
  testing = true
  const client = session.fromPartition('nexus-proxy-check', { cache: false })
  try {
    await client.closeAllConnections()
    await client.setProxy({ mode: 'fixed_servers', proxyRules: url })
    const start = Date.now()
    const response = await client.fetch('https://chatgpt.com/', {
      method: 'HEAD',
      credentials: 'omit',
      redirect: 'manual',
      signal: AbortSignal.timeout(8000)
    })
    if (response.status >= 400) {
      throw new Error(`HTTP ${response.status}`)
    }
    return `ChatGPT 可达 · ${Date.now() - start} ms`
  } catch (error) {
    throw new Error(
      error instanceof Error && /^HTTP \d+$/.test(error.message)
        ? `ChatGPT 返回 ${error.message}`
        : '连接失败，请检查代理地址、端口和网络。'
    )
  } finally {
    testing = false
  }
}
export async function accountProxy(value: unknown) {
  const action = proxyAction.parse(value)
  const file = join(root, 'proxy.json')
  if (action.kind === 'read') {
    if (!existsSync(file)) {
      return ''
    }
    try {
      return address(JSON.parse(readFileSync(file, 'utf8')).url)
    } catch {
      throw new Error('代理配置无效，请重新保存。')
    }
  }
  if (action.kind === 'test') {
    return probe(address(action.url))
  }
  if (!action.url.trim()) {
    rmSync(file, { force: true })
    return ''
  }
  const url = address(action.url)
  const tmp = `${file}.${randomUUID()}`
  try {
    writeFileSync(tmp, JSON.stringify({ url }), { mode: 0o600, flag: 'wx' })
    renameSync(tmp, file)
  } finally {
    rmSync(tmp, { force: true })
  }
  return url
}

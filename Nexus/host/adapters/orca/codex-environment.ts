import { existsSync, readFileSync } from 'node:fs'
import { join, delimiter } from 'node:path'

export function codexEnvironment(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const key of [
    'PATH',
    'SystemRoot',
    'PATHEXT',
    'ComSpec',
    'TEMP',
    'TMP',
    'TMPDIR',
    'LANG',
    'LC_ALL',
    'SHELL',
    'HTTPS_PROXY',
    'HTTP_PROXY',
    'ALL_PROXY',
    'NO_PROXY',
    'https_proxy',
    'http_proxy',
    'all_proxy',
    'no_proxy'
  ]) {
    if (process.env[key]) {
      env[key] = process.env[key]
    }
  }
  if (process.platform === 'darwin') {
    env.PATH = [
      ...new Set([
        ...(env.PATH || '/usr/bin:/bin').split(delimiter),
        '/opt/homebrew/bin',
        '/usr/local/bin'
      ])
    ].join(delimiter)
  }
  const file = join(home, '..', 'proxy.json')
  if (existsSync(file)) {
    const proxy = new URL(JSON.parse(readFileSync(file, 'utf8')).url)
    if (
      !['http:', 'https:', 'socks5:'].includes(proxy.protocol) ||
      proxy.username ||
      proxy.password
    ) {
      throw new Error('请检查 Nexus 代理地址')
    }
    for (const key of ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY']) {
      env[key] = env[key.toLowerCase()] = proxy.href
    }
    env.NO_PROXY = env.no_proxy = 'localhost,127.0.0.1,::1'
  }
  return {
    ...env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: home,
    LOCALAPPDATA: home,
    CODEX_HOME: home
  }
}

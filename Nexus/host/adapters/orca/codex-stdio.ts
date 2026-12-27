import { existsSync, readFileSync } from 'node:fs'
import { join, delimiter } from 'node:path'
import { spawnProcess } from '../../../core/packages/process-host/src/run-process'
import { forceTerminateProcessTree } from '../../../core/packages/process-host/src/process-tree-termination'
import { createCodexRecordReader } from '../../../core/main/codex/app-server/codex-agent-message-delta-merging'
import { readRecord } from '../../../core/main/codex/app-server/codex-item-field-readers'

type Frame = Record<string, unknown>
export class ExpiredLogin extends Error {
  constructor() {
    super('登录已失效，请在账户管理中更新 Orca 登录或重新授权。')
  }
}
export function expiredLogin(error: unknown) {
  const { message, code } = readRecord(error)
  return (
    code === 401 ||
    (typeof message === 'string' &&
      /\b401\b|refresh_token_(expired|reused|invalidated)|token has expired|refresh token (?:has|was)|please sign in again/i.test(
        message
      ))
  )
}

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

export function startCodexServer(
  home: string,
  onMessage: (frame: Frame) => void,
  key?: string,
  relayUrl?: string
) {
  const child = spawnProcess({
    program: 'codex',
    args: [
      'app-server',
      '--stdio',
      '-c',
      'cli_auth_credentials_store="file"',
      '-c',
      'analytics.enabled=false',
      ...(relayUrl
        ? [
            '-c',
            'model_provider="nexus"',
            '-c',
            `model_providers.nexus={name="Nexus",wire_api="responses",base_url=${JSON.stringify(relayUrl)},env_key="NEXUS_PROVIDER_KEY",requires_openai_auth=false,request_max_retries=0,stream_max_retries=0}`,
            '-c',
            'shell_environment_policy.exclude=["NEXUS_PROVIDER_KEY"]'
          ]
        : [])
    ],
    cwd: home,
    env: { ...codexEnvironment(home), ...(key ? { NEXUS_PROVIDER_KEY: key } : {}) },
    stdio: 'pipe',
    detached: process.platform !== 'win32'
  })
  let sequence = 0
  let retriedDiscovery = false
  let retry: ReturnType<typeof setTimeout> | undefined
  let closed = false
  let pending:
    | {
        id: number
        method: string
        params: Frame
        reply: (result: Frame) => void
        timer: NodeJS.Timeout
        refuse?: (error: Error) => void
        recover?: (error: Frame) => boolean
      }
    | undefined
  const late = new Set<number>()
  let settle!: (error?: Error) => void
  const done = new Promise<void>((resolve, reject) => {
    settle = (error) => {
      if (closed) {
        return
      }
      closed = true
      clearTimeout(pending?.timer)
      clearTimeout(retry)
      pending?.refuse?.(new Error('未收到补充回执，请核对当前会话'))
      if (error) {
        reject(error)
      } else {
        resolve()
      }
    }
  })
  const exited = new Promise<void>((resolve) => child.once('close', () => resolve()))
  const disconnected = () => settle(new Error('Codex 连接已中断，请核对本轮结果'))
  child.once('error', (error) =>
    settle(
      new Error(
        'code' in error && error.code === 'ENOENT'
          ? '未找到 Codex，请检查安装和 PATH'
          : '无法启动 Codex'
      )
    )
  )
  child.once('close', disconnected)
  child.stdin.on('error', disconnected)
  child.stdout.on('error', disconnected)
  child.stdout.once('end', disconnected)
  child.stderr.on('error', disconnected)
  child.stderr.resume()

  function send(frame: Frame) {
    if (!closed) {
      child.stdin.write(`${JSON.stringify(frame)}\n`)
    }
  }

  // Run reply handlers inline so a turn's id is known before the next record in the same chunk.
  function request(
    method: string,
    params: Frame,
    reply: (result: Frame) => void,
    refuse?: (error: Error) => void,
    recover?: (error: Frame) => boolean
  ) {
    if (closed || pending) {
      throw new Error('Codex 请求顺序异常')
    }
    const id = ++sequence
    const timer = setTimeout(
      () => {
        if (!refuse) {
          return settle(new Error(`Codex ${method} 响应超时，请核对任务状态`))
        }
        pending = undefined
        late.add(id)
        refuse(new Error('补充回执超时，请先核对当前会话，避免重复发送'))
      },
      refuse ? 6000 : 30000
    )
    pending = { id, method, params, reply, timer, refuse, recover }
    send({ id, method, params })
  }

  const invalid = () => settle(new Error('Codex 返回了无法处理的消息'))
  createCodexRecordReader({
    stdout: child.stdout,
    onRecord(value) {
      if (closed) {
        return
      }
      const frame = readRecord(value)
      try {
        if (typeof frame.method === 'string') {
          return onMessage(frame)
        }
        if (typeof frame.id === 'number' && late.delete(frame.id)) {
          return
        }
        if (!pending || frame.id !== pending.id) {
          return invalid()
        }
        clearTimeout(pending.timer)
        const { method, params, reply, refuse, recover } = pending
        pending = undefined
        if (frame.error || !frame.result) {
          if (frame.error && recover?.(readRecord(frame.error))) {
            return
          }
          if (
            !key &&
            (method === 'account/read' ||
              method === 'account/rateLimits/read' ||
              method === 'getAuthStatus') &&
            expiredLogin(frame.error)
          ) {
            return settle(new ExpiredLogin())
          }
          if (
            method === 'account/read' &&
            readRecord(frame.error).message === 'workspace routing discovery failed'
          ) {
            if (retriedDiscovery) {
              return settle(new Error('无法连接 ChatGPT 工作区，请检查本机代理后重试'))
            }
            retriedDiscovery = true
            retry = setTimeout(() => {
              if (!closed) {
                request(method, params, reply, refuse)
              }
            }, 800)
            return
          }
          if (refuse) {
            return refuse(new Error('Codex 未接受补充，可改为排队'))
          }
          return settle(new Error('Codex 请求失败，请检查账户、工作目录与原生会话'))
        }
        reply(readRecord(frame.result))
      } catch (error) {
        settle(error instanceof Error ? error : new Error('Codex 消息处理失败'))
      }
    },
    onRejected: invalid,
    onFatal: invalid
  })

  async function close() {
    settle()
    child.stdin.end()
    let timer: NodeJS.Timeout | undefined
    const grace = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), 1500)
    })
    const stopped = await Promise.race([exited.then(() => true), grace])
    clearTimeout(timer)
    if (!stopped && !(await forceTerminateProcessTree(child))) {
      throw new Error('未能确认 Codex 进程树已退出，请检查主机')
    }
  }

  return { done, settle, send, request, close }
}

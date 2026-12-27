import * as http from 'node:http'
import * as https from 'node:https'
import { readRecord } from '../../core/main/codex/app-server/codex-item-field-readers'
import { redactString } from '../../core/shared/observability/redactor'
import { baseUrl } from '../adapters/relay/transport'
import { testRelay } from '../adapters/relay/probe'
import { modelId, type ProviderProbe } from '../../protocol/profiles'
import { codexEnvironment } from '../adapters/orca/codex-stdio'
import type { Profiles } from './profiles'

export async function probeProvider(registry: Profiles, input: ProviderProbe) {
  const existing = input.id ? registry.get(input.id) : undefined
  if (existing && (existing.provider !== input.provider || existing.endpoint !== input.endpoint)) {
    throw new Error('账户端点已改变，请重新打开')
  }
  const key = input.key ?? (existing && registry.key(existing))
  if (!key) {
    throw new Error('请先填写 API Key')
  }
  if (input.provider === 'relay' && input.model) {
    await testRelay({
      model: input.model,
      key,
      endpoint: input.endpoint,
      home: registry.directory('default')
    })
    return []
  }
  const anthropic = input.provider === 'anthropic'
  const base =
    input.provider === 'relay'
      ? `${baseUrl(input.endpoint)}/v1`
      : input.endpoint.replace(/\/+$/, '')
  const url = new URL(
    base +
      (anthropic && !base.endsWith('/v1') ? '/v1' : '') +
      (input.model ? (anthropic ? '/messages' : '/responses') : '/models')
  )
  const headers: Record<string, string> = anthropic
    ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
    : { Authorization: `Bearer ${key}` }
  const body = input.model
    ? JSON.stringify(
        anthropic
          ? {
              model: input.model,
              messages: [{ role: 'user', content: 'Reply OK' }],
              max_tokens: 16
            }
          : { model: input.model, input: 'Reply OK', max_output_tokens: 32, store: false }
      )
    : undefined
  if (body) {
    headers['Content-Type'] = 'application/json'
  }
  const proxyEnv = codexEnvironment(registry.directory('default'))
  const direct = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const transport = url.protocol === 'https:' ? https : http
  const agent = new transport.Agent(direct ? {} : { proxyEnv })
  try {
    const { status, data } = await new Promise<{ status: number; data: string }>(
      (resolve, reject) => {
        const req = transport.request(
          url,
          { headers, agent, method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(7500) },
          (res) => {
            let data = ''
            res.on('error', reject)
            res.setEncoding('utf8')
            res.on('data', (chunk: string) => {
              data += chunk
              if (data.length > 1024 * 1024) {
                res.destroy(new Error('too large'))
              }
            })
            res.on('end', () => resolve({ status: res.statusCode ?? 0, data }))
          }
        )
        req.on('error', reject)
        req.end(body)
      }
    ).catch(() => {
      throw new Error('无法连接，请检查接口地址、代理或超时设置')
    })
    if (status === 401 || status === 403) {
      throw new Error('鉴权失败，请检查密钥及访问权限')
    }
    if (status === 429) {
      throw new Error('请求受限，请核对额度或稍后再试')
    }
    if (status < 200 || status >= 300) {
      throw new Error(`接口返回 HTTP ${status}，请检查协议及地址`)
    }
    let reply: Record<string, unknown>
    try {
      reply = readRecord(JSON.parse(data))
    } catch {
      throw new Error('接口没有返回有效 JSON')
    }
    if (input.model) {
      const content = anthropic
        ? reply.content
        : Array.isArray(reply.output)
          ? reply.output.flatMap((v) => readRecord(v).content)
          : []
      if (
        reply.error ||
        !Array.isArray(content) ||
        !content.some((v) => {
          const t = readRecord(v).text
          return typeof t === 'string' && t.trim()
        })
      ) {
        throw new Error('未收到有效文本，请核对模型与协议')
      }
      return []
    }
    const ids = Array.isArray(reply.data)
      ? reply.data
          .map((v) => readRecord(v).id)
          .filter(
            (v): v is string =>
              typeof v === 'string' &&
              modelId.safeParse(v).success &&
              v !== key &&
              (key.length < 8 || !v.includes(key)) &&
              redactString(v) === v
          )
      : []
    if (!ids.length) {
      throw new Error('未发现可用模型，请手动填写模型 ID 后测试回复')
    }
    return [...new Set(ids)].slice(0, 500)
  } finally {
    agent.destroy()
  }
}

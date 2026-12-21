import { randomBytes, randomUUID } from 'node:crypto'
import { listen, upstreamUrl } from './gateway.mjs'
import { orcaRelays } from './orca-relays.mjs'
import { clientId } from './options.mjs'
import { settingsStore } from './settings.mjs'
import { stripTags } from './engine/reminders.mjs'

let shutdown

function makeRoute(input, port) {
  const name = input.name?.trim()
  const key = input.key?.trim()
  if (!name || name.length > 64 || /[\r\n]/.test(name)) {
    throw new Error('中转站名称需为 1 到 64 个字符。')
  }
  if (!key || !/^[!-~]{1,8192}$/.test(key) || key.startsWith('po-local-')) {
    throw new Error('请输入上游 API 密钥，请勿填写插件的本地密钥。')
  }
  return {
    id: randomUUID(),
    name,
    agent: clientId(input.agent),
    baseUrl: upstreamUrl(input.baseUrl, port),
    key,
    token: `po-local-${randomBytes(32).toString('hex')}`
  }
}

export default async function activate(orca) {
  const { storage, secrets, panels } = orca
  const config = await settingsStore(storage)
  const usage = new Map(Object.entries((await storage.get('usage')) ?? {}))
  let server
  let bindError = ''
  let flushTimer
  let savedPort = (await storage.get('port')) ?? 0
  let pending = Promise.resolve()

  function serialized(fn) {
    return (...args) => {
      const result = pending.then(() => fn(...args))
      pending = result.catch(() => {})
      return result
    }
  }

  const flush = serialized(async () => {
    await storage.set('usage', Object.fromEntries(usage))
    panels.post('usage.changed', Object.fromEntries(usage))
  })

  const state = {
    log: (message) => orca.log(message.slice(0, 3000)),
    get options() {
      return config.options
    },
    routes: [],
    count(agent, changed, calls = 1) {
      const row = usage.get(agent) ?? { calls: 0, changed: 0 }
      row.calls += calls
      row.changed += Number(changed)
      usage.set(agent, row)
      if (!flushTimer) {
        flushTimer = setTimeout(() => {
          flushTimer = undefined
          void flush().catch(() => orca.log('调用统计暂时无法保存。'))
        }, 1000)
      }
    }
  }

  const native = orcaRelays(orca, config, (calls, changed) => state.count('codex', changed, calls))

  function summary() {
    return {
      native: native.summary(),
      routes: state.routes.map(({ id, name, agent, baseUrl }) => ({ id, name, agent, baseUrl })),
      port: server?.address()?.port ?? null,
      error: bindError,
      enabled: state.options.enabled
    }
  }

  function announce() {
    const info = summary()
    const error = info.error || info.native?.error
    const ready = info.port || info.native?.count
    const label = error
      ? '连接异常'
      : !ready
        ? '待接入'
        : info.native?.active || (info.port && info.enabled)
          ? '已启用'
          : '未处理'
    void orca.host
      .call('statusBar.update', {
        id: 'gateway',
        text: `提示词 · ${label}`,
        tone: error ? 'warning' : 'neutral',
        tooltip:
          error ||
          (info.native?.count
            ? `已选择 ${info.native.count} 个 Orca 中转站`
            : info.port
              ? `提示词替换 · 127.0.0.1:${info.port}`
              : '在「提示词替换 → 中转站」选择站点')
      })
      .catch(() => {})
    panels.post('gateway.changed', info)
    return info
  }

  function close() {
    server?.close()
    server?.closeAllConnections()
    server = undefined
  }

  async function connect(port = savedPort) {
    bindError = ''
    if (!state.routes.length) {
      close()
    } else if (!server) {
      try {
        server = await listen(state, port)
        const bound = server.address().port
        if (bound !== savedPort) {
          await storage.set('port', bound)
          savedPort = bound
        }
      } catch (error) {
        close()
        bindError =
          error.code === 'EADDRINUSE'
            ? `本机端口 ${port} 已占用，请释放后重试，或重新分配端口。`
            : '无法启动本机网关，请检查本机端口和插件存储。'
      }
    }
    return announce()
  }

  async function reload(port) {
    try {
      state.routes = JSON.parse((await secrets.get('upstreams')) ?? '[]')
    } catch {
      bindError = '无法读取上游密钥，请检查系统钥匙串后重试。'
      return announce()
    }
    return connect(port)
  }

  async function saveRoutes(routes) {
    const text = JSON.stringify(routes)
    if (text.length > 64000) {
      throw new Error('中转站密钥存储已满，请先删除不用的中转站。')
    }
    if (bindError && !state.routes.length) {
      throw new Error(bindError)
    }
    await secrets.set('upstreams', text)
    state.routes = routes
    return connect()
  }

  panels.handle(
    'gateway.get',
    serialized(async () => {
      await native.refresh()
      return { ...summary(), usage: Object.fromEntries(usage), defaults: stripTags() }
    })
  )
  panels.handle(
    'relay.select',
    serialized(async (input) => {
      await native.toggle(input)
      return announce()
    })
  )
  panels.handle(
    'gateway.retry',
    serialized(({ newPort }) => reload(newPort ? 0 : savedPort))
  )
  panels.handle(
    'route.save',
    serialized(async (input) => {
      const created = makeRoute(input, savedPort)
      const old = state.routes.find((item) => item.id === input.id)
      if (input.id && !old) {
        throw new Error('该中转站已移除，请重新读取。')
      }
      if (state.routes.some((item) => item.name === created.name && old !== item)) {
        throw new Error('中转站名称已存在。')
      }
      if (old && old.baseUrl === created.baseUrl && old.agent === created.agent) {
        created.id = old.id
        created.token = old.token
      }
      const info = await saveRoutes(
        old ? state.routes.map((r) => (r === old ? created : r)) : [...state.routes, created]
      )
      return { info, id: created.id }
    })
  )
  panels.handle(
    'route.remove',
    serialized(({ id }) => saveRoutes(state.routes.filter((item) => item.id !== id)))
  )
  panels.handle('route.token', ({ id }) => {
    const route = state.routes.find((item) => item.id === id)
    if (!route) {
      throw new Error('该中转站已移除。')
    }
    return route.token
  })
  panels.handle('options.read', (input) => config.read(input))
  panels.handle(
    'options.write',
    serialized(async (input, context) => {
      const result = await config.write(input, context)
      if (result.saved) {
        await native.refresh(true)
        announce()
        result.error = native.summary()?.error
      }
      return result
    })
  )

  shutdown = async () => {
    close()
    if (flushTimer) {
      clearTimeout(flushTimer)
      await flush()
    }
    await pending
  }
  await native.refresh(true)
  await reload(savedPort)
}

export async function deactivate() {
  await shutdown?.()
}

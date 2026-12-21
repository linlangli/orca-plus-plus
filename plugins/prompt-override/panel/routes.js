import { action, ask, call, field, get, labels, message, report } from './controls.js'

let editing
function editor(route) {
  editing = route?.id
  get('editTitle').textContent = editing ? '编辑上游' : '添加上游'
  get('rotate').hidden = !editing
  get('name').value = route?.name ?? ''
  get('url').value = route?.baseUrl ?? ''
  get('client').value = route?.agent ?? 'codex'
  get('key').value = ''
  get('editor').hidden = false
  get('newRoute').hidden = true
  get('cancelRoute').hidden = !get('routeList').childElementCount
  get('editor').scrollIntoView({ block: 'nearest' })
}

function cancel() {
  get('editor').hidden = true
  get('key').value = ''
  get('newRoute').hidden = false
  editing = undefined
}

async function reveal(f, id) {
  const token = f('token')
  if (token.value) {
    token.value = ''
    f('show').textContent = '显示本地密钥'
    return
  }
  token.value = await call('route.token', { id })
  f('show').textContent = '隐藏密钥'
  token.select()
}

function rowFor(route, port) {
  const row = get('routeTemplate').content.firstElementChild.cloneNode(true)
  row.querySelector('h2').textContent = route.name
  row.querySelector('.chip').textContent = route.agent
  const f = field(row)
  f('base').textContent = route.baseUrl
  const version = new URL(route.baseUrl).pathname.match(/\/(v1beta|v1alpha)$/)?.[1] ?? 'v1'
  f('address').value = port ? `http://127.0.0.1:${port}/${version}` : '网关尚未运行'
  for (const input of row.querySelectorAll('input')) {
    input.onclick = () => input.select()
  }
  action(f('show'), () => reveal(f, route.id))
  f('edit').onclick = () => editor(route)
  f('delete').onclick = () =>
    ask(`移除「${route.name}」会让使用这把本地密钥的连接失效。`, '移除', async () => {
      if (editing === route.id) {
        cancel()
      }
      renderRoutes(await call('route.remove', { id: route.id }))
      message('已移除中转站。')
    })
  return row
}

function relayRow(relay) {
  const row = document.createElement('label')
  row.className = 'check'
  const checkbox = document.createElement('input')
  checkbox.type = 'checkbox'
  checkbox.checked = relay.selected
  const title = document.createElement('strong')
  title.textContent = relay.name
  const protocol = document.createElement('small')
  protocol.textContent = relay.chatCompletions ? 'Chat Completions' : 'Responses'
  row.append(checkbox, title, protocol)
  checkbox.onchange = async () => {
    get('relayList').inert = true
    message()
    try {
      const info = await call('relay.select', { id: relay.id, checked: checkbox.checked })
      renderRoutes(info)
      message('中转站选择已保存。')
    } catch (error) {
      checkbox.checked = relay.selected
      report(error)
    } finally {
      get('relayList').inert = false
    }
  }
  return row
}

function renderNative(native) {
  get('nativeRelays').hidden = !native
  if (!native) {
    get('manual').open = true
    return
  }
  get('relayList').replaceChildren(...native.relays.map(relayRow))
  get('relayHint').classList.toggle('danger', Boolean(native.error))
  get('relayHint').textContent =
    native.error ||
    (!native.relays.length
      ? '暂无中转站。请先在「设置 → 中转站」添加，再点击刷新。'
      : !native.count
        ? '尚未选择中转站。官方账号和未勾选的站点不受影响。'
        : native.active
          ? `已选 ${native.count} 个中转站，使用 Codex 提示词设置。`
          : `已选 ${native.count} 个中转站。请启用提示词处理并确保客户端包含 Codex。`)
  get('goPrompt').hidden = !native.count || native.active
}

export function renderRoutes(info) {
  renderNative(info.native)
  const connected = info.port || info.native?.count
  get('connection').textContent =
    info.error || info.native?.error
      ? '连接异常'
      : !connected
        ? '未接入'
        : info.native?.active || (info.enabled && info.port)
          ? '处理已启用'
          : '处理已关闭'
  get('onboarding').hidden = Boolean(connected)
  get('portError').hidden = !info.error
  get('portMessage').textContent = info.error
  get('rebind').hidden = !info.routes.length
  get('routeList').replaceChildren(...info.routes.map((route) => rowFor(route, info.port)))
  if ((!info.native || get('manual').open) && !info.routes.length && get('editor').hidden) {
    editor()
  }
}

export function initRoutes() {
  for (const id of Object.keys(labels).filter((id) => id !== 'unknown')) {
    get('known').append(new Option(labels[id], id))
  }
  get('manual').ontoggle = () => {
    if (get('manual').open && !get('routeList').childElementCount && get('editor').hidden) {
      editor()
    }
    if (!get('manual').open) {
      cancel()
      for (const token of get('routeList').querySelectorAll('[data-field="token"]')) {
        token.value = ''
      }
    }
  }
  get('newRoute').onclick = () => editor()
  get('cancelRoute').onclick = cancel
  action(get('saveRoute'), async () => {
    const input = {
      name: get('name').value.trim(),
      agent: get('client').value.trim(),
      baseUrl: get('url').value.trim(),
      key: get('key').value.trim()
    }
    if (!input.name || !input.agent || !input.baseUrl || !input.key) {
      throw new Error('请填写中转站名称、客户端标识、上游地址和密钥。')
    }
    if (editing) {
      input.id = editing
    }
    const { info, id } = await call('route.save', input)
    cancel()
    renderRoutes(info)
    const row = get('routeList').children[info.routes.findIndex((item) => item.id === id)]
    row.scrollIntoView({ block: 'nearest' })
    message(info.error || '已保存。请在客户端中使用本地地址和本地密钥。', Boolean(info.error))
  })
  action(get('retry'), async () => renderRoutes(await call('gateway.retry', { newPort: false })))
  get('rebind').onclick = () =>
    ask('分配新端口后，所有客户端都需要更新本地地址。', '更换端口', async () => {
      renderRoutes(await call('gateway.retry', { newPort: true }))
    })
}

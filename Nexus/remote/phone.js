const $ = (s) => document.querySelector(s)
const list = $('#sessions'),
  log = $('main'),
  field = $('textarea'),
  error = $('[role=alert]')
const drafts = new Map()
const invitation = location.hash.slice(1)
history.replaceState(null, '', '/')
window.addEventListener('hashchange', () => {
  if (/^#[a-f0-9]{48}$/.test(location.hash)) {
    location.reload()
  }
})
let identity
let awaitingApproval = false
let stopped = false
let failures = 0
const pairing = $('#pairing')
const encode = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
async function digest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}
function storedKey(value) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('nexus-phone', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('keys')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const transaction = db.transaction('keys', value ? 'readwrite' : 'readonly')
      const store = transaction.objectStore('keys')
      const request = value ? store.put(value, 'device') : store.get('device')
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
      db.close()
    }
  })
}
let data,
  active,
  busy = false,
  online = false,
  cursor = 0,
  revision,
  events = [],
  timer,
  polling = false
async function post(url, body) {
  const headers = { 'Content-Type': 'application/json' }
  const signal = AbortSignal.timeout(12000)
  const challenge = await fetch('/challenge', { method: 'POST', headers, signal })
  if (!challenge.ok) {
    throw new Error('暂时无法连接，正在重试…')
  }
  const nonce = await challenge.json()
  const payload = JSON.stringify(body)
  const message = new TextEncoder().encode(JSON.stringify([location.origin, url, nonce, payload]))
  const signature = encode(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, identity.privateKey, message)
  )
  const response = await fetch(url, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({ nonce, payload, key: identity.key, signature })
  })
  if (response.status === 403) {
    stopped = true
    $('#standalone').hidden = false
    pairing.hidden = true
    online = false
    active = undefined
    data = undefined
    events = []
    log.replaceChildren()
    list.replaceChildren()
    field.value = ''
    drafts.clear()
    controls()
    throw new Error('配对已失效，请在电脑上重新生成二维码并扫码。')
  }
  if (stopped) {
    throw new Error('配对已失效，请重新扫码。')
  }
  if (response.status === 409) {
    throw new Error('连接已过期，请重试。')
  }
  const value = await response.json()
  if (!response.ok) {
    throw new Error(value)
  }
  if (response.status === 202) {
    pairing.hidden = false
    pairing.textContent = `在主机的「远程访问」中输入配对码 · ${identity.code}`
    return undefined
  }
  return value
}
function controls() {
  const disabled = busy || !online || !active
  const running = ['running', 'approval', 'stopping'].includes(active?.status)
  const route = active?.remote
  const pending = active?.queued ?? []
  const queue = $('#queue')
  queue.hidden = !pending.length
  const labels = pending
    .map((target, i) =>
      target ? `${i + 1} ${target.account} · ${target.model ?? target.agent}` : ''
    )
    .filter(Boolean)
  $('#queue summary').textContent = active?.paused
    ? `队列已暂停 · ${pending.length} 条，需在电脑核对`
    : `排队中 · ${pending.length} 条`
  $('#queue small').textContent = !pending.length
    ? ''
    : labels.length
      ? labels.join('\n')
      : '全部沿用当前账户和模型'
  if (!pending.length) {
    queue.open = false
  }
  const usage = route?.thread?.usage
  const context = usage?.windowTokens
    ? `上下文 ${Math.min(100, Math.round((100 * usage.usedTokens) / usage.windowTokens))}%`
    : usage
      ? `输入 ${usage.usedTokens} Tokens`
      : ''
  $('#route').hidden = !route
  $('#route').textContent = route
    ? [
        active.nextRoute ? '下条' : '',
        route.unavailable ? '账户不可用' : route.account,
        route.model,
        route.agent
      ]
        .filter(Boolean)
        .join(' · ') +
      (route.permission || context
        ? `\n${[route.permission, context].filter(Boolean).join(' · ')}`
        : '')
    : ''
  $('#send').disabled =
    disabled || running || pending.length > 0 || route?.unavailable || !field.value.trim()
  $('#add').disabled = busy || !online
  list.disabled = busy
  field.disabled = disabled
  $('#stop').hidden = !running
  $('#stop').disabled = disabled
  $('section').hidden = !active?.approvalId
  $('pre').textContent = active?.approvalText || '请在电脑查看审批详情'
  $('#allow').disabled = disabled || active?.editApproval || !active?.approvalText
  $('#deny').disabled = disabled
  $('#state').textContent = online
    ? {
        running: '执行中',
        idle: '就绪',
        approval: '待审批',
        failed: '失败',
        stopped: '已停止',
        interrupted: '中断',
        stopping: '停止中'
      }[active?.status] || '在线'
    : '离线'
}
function show(id) {
  const changed = id !== active?.id
  active = data.sessions.find((s) => s.id === id)
  if (changed) {
    $('#queue').open = false
    field.value = drafts.get(id) || ''
  }
  const bottom = changed || log.scrollTop + log.clientHeight >= log.scrollHeight - 60
  log.replaceChildren()
  let previous
  for (const e of events.filter((e) => e.sessionId === id).slice(-500)) {
    if (e.type === 'delta' && previous === 'delta') {
      log.lastChild.append(e.text)
      continue
    }
    const node = document.createElement(['user', 'delta'].includes(e.type) ? 'article' : 'pre')
    node.className = e.type
    node.textContent = e.text
    log.append(node)
    previous = e.type
  }
  if (bottom) {
    log.scrollTop = log.scrollHeight
  }
  controls()
}
function render(next) {
  const id = list.value
  data = next
  for (const e of data.events) {
    const last = events.at(-1)
    if (
      last &&
      last.sessionId === e.sessionId &&
      e.type === 'delta' &&
      last.type === 'delta' &&
      last.runId === e.runId &&
      last.text.length < 64000
    ) {
      last.text += e.text
    } else {
      events.push({ ...e })
    }
  }
  if (events.length > 3000) {
    events = events.slice(-3000)
  }
  cursor = data.events.at(-1)?.sequence ?? cursor
  revision = data.hasMore ? undefined : data.revision
  $('#host').textContent = data.hostName
  list.replaceChildren()
  for (const s of data.sessions) {
    const w = data.workspaces.find((w) => w.id === s.workspaceId)
    const project = data.projects.find((p) => p.id === w?.projectId)
    const title = [project?.name, w?.name, s.title].filter(Boolean).join(' / ')
    list.add(new Option((s.approvalId ? '待审批 · ' : '') + title, s.id))
  }
  list.value =
    data.sessions.find((s) => s.id === id)?.id ??
    data.sessions.find((s) => s.approvalId)?.id ??
    data.sessions[0]?.id ??
    ''
  show(list.value)
}
async function poll() {
  clearTimeout(timer)
  if (polling || stopped || !identity) {
    return
  }
  polling = true
  try {
    let next = await post('/call', { method: 'snapshot', known: revision, after: cursor })
    failures = 0
    if (next === undefined) {
      online = false
      return
    }
    if (awaitingApproval) {
      await storedKey(identity)
      awaitingApproval = false
    }
    pairing.hidden = true
    if (next && data && next.revision.split('.')[0] !== data.revision.split('.')[0]) {
      next = await post('/call', { method: 'snapshot', after: 0 })
      cursor = 0
      events = []
    }
    if (!online) {
      error.textContent = ''
    }
    online = true
    if (next) {
      render(next)
    }
  } catch (e) {
    online = false
    if (!stopped) {
      failures++
      error.textContent = '连接已中断，正在重连…'
      return
    }
    error.textContent = e.message
  } finally {
    polling = false
    controls()
    if (!stopped) {
      const backoff = Math.min(30000, 1000 * 2 ** (failures - 1) + Math.random() * 250)
      timer = setTimeout(
        poll,
        failures ? backoff : online && data?.hasMore ? 10 : document.hidden ? 5000 : 1500
      )
    }
  }
}
async function run(command) {
  if (busy || !online) {
    return
  }
  busy = true
  controls()
  error.textContent = ''
  try {
    const result = await post('/call', command)
    if (command.method === 'send') {
      drafts.delete(command.sessionId)
      field.value = ''
    }
    if (typeof result === 'string' && ['new', 'chat'].includes(command.method)) {
      const option = new Option('新会话', result)
      list.add(option)
      list.value = result
      active = undefined
      field.value = ''
    }
    await poll()
  } catch (e) {
    error.textContent = e.message
  } finally {
    busy = false
    controls()
  }
}
list.onchange = () => show(list.value)
field.oninput = () => {
  drafts.set(active.id, field.value)
  controls()
}
$('#send').onclick = () =>
  run({
    method: 'send',
    sessionId: active.id,
    prompt: field.value.trim(),
    operationId: crypto.randomUUID()
  })
$('#stop').onclick = () => run({ method: 'stop', runId: active.runId })
$('#add').onclick = () => {
  const folder = data.workspaces.find((w) => w.id === active?.workspaceId && w.projectId)
  run({
    method: folder ? 'new' : 'chat',
    workspaceId: folder?.id,
    operationId: crypto.randomUUID()
  })
}
for (const allow of [true, false]) {
  $(allow ? '#allow' : '#deny').onclick = () => {
    if (!allow || window.confirm(active.approvalText)) {
      run({ method: 'decide', approvalId: active.approvalId, allow })
    }
  }
}
controls()
async function start() {
  if (invitation) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'sign',
      'verify'
    ])
    const bytes = await crypto.subtle.exportKey('spki', pair.publicKey)
    const hash = await digest(new TextEncoder().encode(await digest(bytes)))
    identity = {
      key: encode(bytes),
      privateKey: pair.privateKey,
      code: String(Number.parseInt(hash.slice(0, 12), 16) % 1000000).padStart(6, '0')
    }
    const name = navigator.userAgent.match(/iPhone|iPad|Android/)?.[0] || '手机'
    await post('/pair', { ticket: invitation, name })
    awaitingApproval = true
    if (!(await storedKey())) {
      await storedKey(identity)
    }
  } else {
    identity = await storedKey()
  }
  if (!identity) {
    $('#standalone').hidden = false
    return
  }
  window.addEventListener('online', poll)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      void poll()
    }
  })
  await poll()
}
$('#add-device').onclick = () => {
  $('#standalone').hidden = !$('#standalone').hidden
  if (!$('#standalone').hidden) {
    $('#link').focus()
  }
}
$('#connect').onclick = () => {
  const link = $('#link').value.trim()
  $('#link').value = ''
  if (!/^https:\/\/[a-z0-9-]+\.[a-z0-9.-]+\.ts\.net:8443\/#[a-f0-9]{48}$/i.test(link)) {
    error.textContent = '请输入完整的 Nexus 配对链接。'
    return
  }
  if (new URL(link).origin !== location.origin) {
    location.assign(link)
    return
  }
  history.replaceState(null, '', link)
  location.reload()
}
start().catch((e) => {
  $('#standalone').hidden = false
  error.textContent = e.message
})

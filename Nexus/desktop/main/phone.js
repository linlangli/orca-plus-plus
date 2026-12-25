const $ = (s) => document.querySelector(s)
const list = $('#sessions'),
  log = $('main'),
  field = $('textarea'),
  error = $('[role=alert]')
const drafts = new Map()
const invitation = location.hash.slice(1)
history.replaceState(null, '', '/')
let token = invitation || sessionStorage.getItem('token')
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
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(24000)
  })
  if (response.status === 403) {
    sessionStorage.clear()
    throw new Error('授权已失效，请在电脑重新开启')
  }
  const value = await response.json()
  if (!response.ok) {
    throw new Error(value)
  }
  return value
}
function controls() {
  const disabled = busy || !online || !active
  const running = ['running', 'approval', 'stopping'].includes(active?.status)
  $('#send').disabled = disabled || running || !field.value.trim()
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
  if (polling) {
    return
  }
  polling = true
  try {
    let next = await post('/call', { method: 'snapshot', known: revision, after: cursor })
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
    log.replaceChildren()
    list.replaceChildren()
    active = undefined
    data = undefined
    revision = undefined
    cursor = 0
    events = []
    field.value = ''
    error.textContent = e.message
  } finally {
    polling = false
    controls()
    if (sessionStorage.getItem('token')) {
      timer = setTimeout(poll, online && data?.hasMore ? 10 : document.hidden ? 5000 : 1500)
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
    token = await post('/pair', {})
    sessionStorage.setItem('token', token)
  }
  await poll()
}
start().catch((e) => {
  error.textContent = e.message
})

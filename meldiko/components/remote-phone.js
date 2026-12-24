function createRemotePhone(api) {
  const {
    main,
    board,
    hosts,
    ic,
    img,
    fill,
    stack,
    esc,
    action,
    store,
    where,
    hostName,
    live,
    status,
    repaint,
    btn,
    dot
  } = api
  const paired = () => store().phones
  const different = () => api.view().host !== host || api.view().session !== n
  const thread = (v) => api.data.botCenter?.[host]?.threads[v]
  const botFor = (v) => api.data.botCenter?.[host]?.entries.find((b) => b.id === thread(v)?.owner)
  const botBusy = (v) => thread(v)?.active
  const blocked = () => botFor(n)?.disabled || botFor(n)?.removed || botFor(n)?.fault
  const ready = () => paired() && !offline() && !blocked()
  const botRows = () =>
    Object.entries(api.data.botCenter?.[host]?.threads || {}).filter(([v]) => {
      const b = botFor(v)
      return b && !b.removed && !b.disabled && !b.fault
    })
  const pairing = ['pair-device', 'pair-confirm'].includes(board)
  let page = 'thread',
    sheet = '',
    host = 0,
    n = 0,
    digits = '',
    followTail = false
  let drafts = {},
    recent = {}
  const key = () => host + '-' + n
  const offline = () => status(host) === '离线'
  const tap = (id, contents, cl = '', label = '', disabled = false) =>
    action('phone:' + id, contents, cl, label, disabled)
  const bubble = (text) => '<div class="rx-bubble">' + esc(text) + '</div>'
  const title = () => where(host, n)[2]
  const hostPicker = () =>
    tap(
      'hosts',
      dot(offline() ? 'mut' : 'green') + hostName(host) + ic('ChevronDown', 12),
      'rx-host-pill',
      '切换执行主机'
    )
  const statusbar = () =>
    `<div class="rx-status fl">10:48${fill}<i></i><svg width="65" height="13" viewBox="0 0 65 13" fill="currentColor" aria-hidden="true"><path d="M0 8h3v4H0zm4.5-2h3v6h-3zM9 3h3v9H9zm4.5-2h3v11h-3zM23 4q8-7 16 0l-1.8 2q-6.2-5.5-12.4 0zM26 7q5-4.5 10 0l-1.8 2q-3.2-2.7-6.4 0zM29 10q2-2 4 0l-2 2.4z"/><rect x="43" y="1.5" width="20" height="10" rx="3" fill="none" stroke="currentColor" opacity=".55"/><rect x="44.5" y="3" width="17" height="7" rx="1.5"/><path d="M64 5h1v3h-1z"/></svg></div>`
  function header() {
    const browsing = page === 'sessions'
    const waiting = api.pending()
    return `<header class="rx-phone-title">
   ${tap(browsing ? 'back' : 'sessions', ic(browsing ? 'ArrowLeft' : 'PanelLeft', 20), 'ib', browsing ? '返回对话' : '切换会话')}
   <div><b class="el">${browsing ? '工作台' : esc(title())}</b>${hostPicker()}</div>
   ${tap('approval', ic('ShieldCheck', 21) + (waiting ? dot('orange') : ''), 'ib', waiting ? '待审批 · 1' : '审批记录')}
  </header>`
  }
  function sessions() {
    const rows = api.sessions(host)
    const bots = botRows()
    let prev = ''
    return `<div class="rx-p-list" data-scroll="rx-choices${host}">
  ${api.pending() ? tap('approval', img('forge', 26) + stack('检查首页构建', 'Mac mini · pnpm build') + fill + '<small class="orange">待审批</small>' + ic('ChevronRight', 15, 'mut'), 'rx-item fl') : ''}
  ${different() ? tap('desk', ic('Laptop', 18) + stack(esc(api.curr()), api.hostName(api.view().host) + ' · 电脑当前会话') + fill + ic('ArrowUpRight', 15, 'mut'), 'rx-item fl') : ''}
  <h3>项目</h3>
  ${
    rows
      .map((v) => {
        const [project, tree, name] = where(host, v)
        const path = project + ' / ' + tree
        const trail =
          prev === path
            ? ''
            : `<div class="fl rx-trail">${ic('FolderOpen', 16)}<b class="el">${esc(project)}</b>${ic('ChevronRight', 12, 'mut')}${ic('PanelsTopLeft', 14, 'mut')}<span class="el">${esc(tree)}</span></div>`
        prev = path
        return trail + row(v, name)
      })
      .join('') || '<small>还没有项目会话</small>'
  }
  <h3>Chats</h3>
  ${api
    .names(host)
    .slice(2)
    .map((name, i) => row(i + 2, name))
    .join('')}
  ${bots.length ? '<h3>Bot 会话</h3>' + bots.map(([v, t]) => tap('session:' + v, api.avatar(botFor(v), 22) + stack(esc(t.title), esc(botFor(v).name)) + fill + (t.active || live(host, +v) ? ic('LoaderCircle', 14, 'blue spin') : n === +v ? ic('Check', 15) : ''), 'rx-item fl ' + (n === +v ? 'sel' : ''))).join('') : ''}
  </div>`
  }
  function row(v, name) {
    const running = live(host, v) || (!host && !v && !api.view().stopped)
    return tap(
      'session:' + v,
      ic(running ? 'LoaderCircle' : 'MessageSquare', 16, running ? 'spin blue' : 'mut') +
        '<span class="el">' +
        esc(name) +
        '</span>' +
        fill +
        (drafts[host + '-' + v] ? '<small>草稿</small>' : '') +
        (n === v ? ic('Check', 16) : ''),
      'rx-item fl ' + (n === v ? 'sel' : '')
    )
  }
  const photo = () =>
    `<div class="rx-photo">${img('field', 342)}<span><small>FIELD NOTES&nbsp; / &nbsp;01</small><b>Iceland</b></span>${ic('Maximize', 15)}</div>`
  function journal() {
    return `${bubble('用这张照片做冰岛系列的封面，保留右下角的小屋。标题放左下，整体像一本旅行杂志。')}
  <div class="rx-sender fl">${img('gpt', 18)}<b>Codex</b><small>10:42</small></div>
  ${tap('trace', ic('ListChecks', 15) + '已读取 3 个文件，分析了 1 张图片' + fill + ic('ChevronRight', 13), 'rx-p-link fl')}
  <p>我把小屋设为裁切焦点，给标题下方加了一层渐变。地点和拍摄日期移到了照片下面。</p>
  ${tap('preview', photo(), 'rx-preview', '查看手机端预览')}
  ${tap('trace', ic('FileDiff', 15) + '2 个文件' + fill + '<span class="green">+42</span><span class="red">−16</span>' + ic('ChevronRight', 14), 'rx-p-link fl')}
  <p>构建通过，预览已在 <b>Mac mini</b> 上启动。</p>
  ${bubble('再看看手机端，别让标题挡住小屋。')}
  ${api.view().stopped ? (api.messages(0, 0).length ? '' : '<small>已停止手机端检查</small>') : tap('trace', ic('LoaderCircle', 15, 'blue spin') + '检查手机端布局' + fill + '390 × 844' + ic('ChevronRight', 13), 'rx-p-link fl')}`
  }
  function botChat() {
    const t = thread(n)
    const b = botFor(n)
    if (!t.sample) return t.origin ? '<p>已接续 ' + esc(t.origin.title) + '</p>' : ''
    return t.sample
      .map((v, j) =>
        j % 2
          ? `<div class="rx-sender fl">${api.avatar(b, 19)}<b>${esc(b.name)}</b></div><p>${esc(v)}</p>`
          : bubble(v)
      )
      .join('')
  }
  function conversation() {
    const [q, a] = api.snippets[api.names(host)[n]] || [title(), '可以继续补充需要处理的内容。']
    const base = thread(n)
      ? botChat()
      : !host && !n
        ? journal()
        : n === -2
          ? bubble('检查首页构建，确认可以正常运行。') + api.approval(true)
          : bubble(q) +
            `<div class="rx-sender fl">${img('gpt', 18)}<b>Codex</b><small>10:42</small></div><p>${esc(a)}</p>`
    const latest = api
      .messages(host, n)
      .map((msg, index) => bubble(msg) + api.feedback(host, n, index))
      .join('')
    const ongoing = live(host, n) || botBusy(n) || (!host && !n && !api.view().stopped)
    const val = drafts[key()] || ''
    const reconnect = store().connecting === host
    return `${offline() ? `<div class="rx-offline fl">${ic('CircleAlert', 14)}${reconnect ? '正在连接…' : '连接中断 · 草稿已保留'}${fill}${reconnect ? '' : action('retry:' + host, '重新连接', 'ba-link')}</div>` : ''}
    <section class="rx-feed" data-scroll="rx-feed${key()}">
      <div class="rx-label fl">${ic('PanelsTopLeft', 14)}<span class="el">${esc(api.address(host, n))}</span></div>
      ${base}${latest}${blocked() ? '<small>该 Bot 暂不可用</small>' : ''}
    </section>
    ${
      n === -2
        ? tap('sessions', ic('MessageSquare', 17) + '返回会话列表', 'rx-return')
        : `<div class="rx-compose">
    <textarea id="rx-draft" rows="1" aria-label="手机消息" placeholder="给 ${hostName(host)} 发送消息">${esc(val)}</textarea>
    ${tap('send', ic('ArrowUp', 20), 'rx-go', '发送到 ' + hostName(host), offline())}
    </div><div class="rx-p-meta fl">${ic(hosts[host][3], 14)}${hostName(host)} · ${host === 1 ? '在线' : status(host)}${fill}${ongoing ? tap('stop', ic('Square', 10) + '停止', 'ba-link', '停止当前任务', offline()) : ''}</div>`
    }`
  }
  function popup() {
    if (!sheet) return ''
    const content = {
      hosts: () => [
        '执行主机',
        hosts
          .map(([name, , , symbol], i) => {
            const v = recent[i] ?? api.currentSession(i)
            const [proj, , label] = where(i, v)
            return tap(
              'host:' + i,
              ic(symbol, 20) +
                stack(name, esc(proj + ' · ' + label)) +
                fill +
                '<small>' +
                (i === 1 ? '在线' : status(i)) +
                '</small>' +
                (i === host ? ic('Check', 15) : ''),
              'fl rx-item ' + (i === host ? 'sel' : '')
            )
          })
          .join('')
      ],
      preview: () => ['手机预览', photo() + '<p>Vík · South Iceland</p>'],
      trace: () => [
        '执行记录',
        api.actions
          .map(
            (a, i) =>
              `<div class="rx-event"><b class="fl">${ic(a[0], 15)}${a[1]}${fill}<small>${i === 5 ? (api.view().stopped ? '已结束' : '执行中') : a[3]}</small></b><code>${esc(a[7])}</code></div>`
          )
          .join('')
      ]
    }[sheet]()
    return `<div class="rx-backdrop"><div class="rx-sheet" role="dialog" aria-label="${content[0]}"><div class="fl"><b>${content[0]}</b>${fill}${tap('close', ic('X', 16), 'ib', '关闭面板')}</div>${content[1]}</div></div>`
  }

  function pair() {
    const { code, error, layer } = api.pairing()
    const waiting = layer === 'request',
      success = paired() && !layer
    const name = success
      ? '已连接 MacBook Pro'
      : waiting
        ? '等待电脑确认'
        : !layer
          ? '设备已断开'
          : '输入配对码'
    const blurb = success
      ? '可以继续查看会话和处理任务。'
      : waiting
        ? '在 MacBook Pro 上核对配对码并允许。'
        : !layer
          ? '在电脑的连接配置中重新发起配对。'
          : '在电脑端打开「连接配置」，选择「配对设备」。'
    const digitsUI = `<label class="rx-digits">${Array.from({ length: 6 }, (_, j) => '<b>' + (waiting ? code[j] : digits[j] || '') + '</b>').join('')}${waiting ? '' : `<input id="rx-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="手机配对码" value="${digits}">`}</label>`
    return `<div class="rx-enroll"><div class="fl">${ic('Smartphone', 24)}${ic('ArrowRightLeft', 18, 'mut')}${ic('Laptop', 26)}</div>
    <h2>${name}</h2><p>${blurb}</p>
    ${layer ? digitsUI : ''}
    ${error ? '<small class="red">' + error + '</small>' : ''}
    ${success ? tap('continue', '继续工作' + ic('ArrowRight', 16), 'contrast') : waiting ? '<div class="fl">' + ic('LoaderCircle', 16, 'blue spin') + '等待授权</div>' : !layer ? action('pair', '重新配对', 'contrast') : tap('request', '请求配对', 'contrast', '', digits.length !== 6) + tap('fill', '填入示例码', 'ba-link')}
  </div>`
  }
  function view() {
    const enroll = pairing || !paired()
    const desk = api.view().host
    return `<div class="rx-duet-bar fl">${ic('Laptop', 17)}<b>MacBook Pro</b>${ic('ChevronRight', 13, 'mut')}${pairing ? '连接配置' : hostName(desk)}${fill}${pairing ? '' : btn('open:devices', ic('MonitorSmartphone', 15) + '连接配置', 'ba-link')}</div>
   <div class="rx-duet-bar rx-phone-bar fl">${ic('Smartphone', 16)}<b>iPhone</b>${fill}${enroll ? (paired() ? '已配对' : '设备配对') : dot(offline() ? 'mut' : 'green') + hostName(host)}</div>
   <section class="rx-phone" aria-label="Nexus 手机端">${statusbar()}${enroll ? pair() : header() + (page === 'sessions' ? sessions() : conversation()) + api.banner(true) + popup()}<div class="rx-home"></div></section>`
  }
  function send() {
    const text = drafts[key()]?.trim()
    if (!text || !ready() || live(host, n)) return
    api.begin(host, n, api.appendMessage(host, n, text), true)
    drafts[key()] = ''
    repaint(true)
  }
  function select(i, v) {
    host = i
    n = v
    recent[i] = n
    if (!pairing) store().phoneView = { host, n, drafts, recent }
    sheet = ''
    page = 'thread'
    followTail = api.messages(host, n).length > 0
  }
  function handle(op, v) {
    if (op === 'continue' && paired()) return api.go('mobile')
    if (op === 'send') return send()
    if (op === 'notify') {
      const j = Object.values(store().jobs)
        .toReversed()
        .find((x) => x.unread)
      if (j) {
        api.read(j.host, j.n)
        select(j.host, j.n)
      }
    }
    if (op === 'desk') select(api.view().host, api.view().session)
    if (op === 'stop' && ready()) {
      const job = live(host, n)
      if (job) job.state = 'stopped'
      else if (thread(n)) thread(n).active = false
      else if (!host && !n) api.stopCheck()
    }
    if (op === 'sessions') page = 'sessions'
    if (op === 'back') page = 'thread'
    if (['hosts', 'trace', 'preview'].includes(op)) sheet = op
    if (op === 'close') sheet = ''
    if (op === 'approval') select(0, -2)
    if (op === 'host') select(+v, recent[v] ?? api.currentSession(+v))
    if (op === 'session') select(host, +v)
    if (op === 'fill') digits = api.pairing().code
    if (op === 'request') api.request(digits)
    repaint()
  }
  function preset() {
    const desk = api.view()
    const saved = store().phoneView
    if (saved && !pairing) {
      drafts = saved.drafts
      recent = saved.recent
    }
    if (board === 'mobile' && saved) select(saved.host, saved.n)
    else select(desk.host, desk.session)
    if (['mobile-relay', 'task-notified'].includes(board)) {
      if (board === 'mobile-relay') select(2, 0)
      if (!api.messages(2, 0).length) {
        const index = api.appendMessage(2, 0, '把年份和地点组合起来，再跑一遍测试。')
        const sample = api.begin(2, 0, index, true)
        sample.state = 'done'
        sample.unread = board === 'task-notified'
      }
    }
    if (board === 'mobile-projects') page = 'sessions'
    if (board === 'mobile-hosts') sheet = 'hosts'
  }
  function keydown(e) {
    if (e.key === 'Escape' && sheet) {
      handle('close')
      return true
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.target.id === 'rx-draft') {
        send()
        return true
      }
      if (e.target.id === 'rx-code') {
        handle('request')
        return true
      }
    }
    return false
  }
  function after() {
    if (!pairing && store().phones) store().phoneView = { host, n, drafts, recent }
    if (followTail) {
      const feed = main.querySelector('.rx-feed')
      if (feed) feed.scrollTop = feed.scrollHeight
      followTail = false
    }
    const send = main.querySelector('.rx-go')
    if (send) send.disabled = !ready() || !!live(host, n) || !drafts[key()]?.trim()
    if (offline())
      for (const b of main.querySelectorAll('.rx-phone .rx-allow button')) b.disabled = true
  }
  main.addEventListener('input', (e) => {
    const input = e.target
    if (input.id === 'rx-draft') {
      drafts[key()] = input.value
      after()
    }
    if (input.id === 'rx-code') {
      digits = input.value = input.value.replace(/\D/g, '').slice(0, 6)
      const error = main.querySelector('.rx-enroll .red')
      if (error) error.hidden = true
      input.parentElement.querySelectorAll('b').forEach((b, j) => (b.textContent = digits[j] || ''))
      main.querySelector('[data-rx="phone:request"]').disabled = digits.length !== 6
    }
  })
  return { view, handle, preset, after, keydown }
}

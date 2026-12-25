function createRemoteControl(api) {
  const {
    main,
    root,
    board,
    hosts,
    ic,
    img,
    esc,
    fill,
    btn,
    ib,
    dot,
    stack,
    line,
    render,
    toast,
    data
  } = api
  const manager = ['devices', 'pair-device', 'pair-confirm', 'resume-remote'].includes(board)
  const duet = [
    'mobile-relay',
    'task-notified',
    'mobile',
    'mobile-hosts',
    'mobile-approval',
    'mobile-projects',
    'pair-device',
    'pair-confirm'
  ].includes(board)
  if (duet) root.classList.add('rx-duet')
  const store = () => (data.remote ??= { jobs: {}, phones: true })
  const local = 1
  const labels = ['macOS', 'macOS', 'Windows']
  const hostName = (i) => hosts[i][0]
  const offline = (i) => !!store().lost?.[i]
  const disconnect = (i) => {
    ;(store().lost ??= {})[i] = true
  }
  const status = (i) => (i === local ? '本机' : offline(i) ? '离线' : hosts[i][2])
  const currentSession = (i) => (api.host === i ? api.session : (api.saved(i)?.session ?? 0))
  const items = (i) => data.projectTrees?.[i]?.items
  function where(i, n = currentSession(i)) {
    const list = items(i) || []
    const s = list.find((s) => s.n === n),
      tree = list.find((t) => t.id === s?.parent),
      project = list.find((p) => p.id === tree?.parent)
    const bot = data.botCenter?.[i]?.threads[n]
    if (bot)
      return [
        data.botCenter[i].entries.find((b) => b.id === bot.owner)?.name || 'Bot',
        '独立对话',
        bot.title
      ]
    if (n === -2) return [hosts[i][4], hosts[i][5], '检查首页构建']
    if (n === -1 || (n >= 2 && n < 10)) return ['Chats', '', api.names(i)[n] || '新对话']
    return [
      project?.name || hosts[i][4],
      tree?.name || hosts[i][5],
      s?.name || api.names(i)[n] || hosts[i][6]
    ]
  }
  const address = (i, n) => where(i, n).slice(0, 2).filter(Boolean).join(' / ')
  const recent = (i) => {
    const [p, , s] = where(i)
    return p + ' · ' + s
  }
  const glyph = (i, z = 17) =>
    `<span class="host-icon">${ic(hosts[i][3], z)}${dot(status(i) === '离线' ? 'mut' : 'green')}</span>`
  const phoneName = 'Linlang 的 iPhone'
  let layer = '',
    target = 0,
    code = '',
    error = '',
    expires = 0,
    clock,
    retry,
    restoredStore,
    previousPair = false,
    busyTimer
  const pending = () => {
    const bot = data.botCenter?.[0]?.entries.find((b) => b.id === 'b2')
    return !data.approval && !bot?.removed && !bot?.disabled
  }
  const replacedCheck = () =>
    api.stopped && Object.values(store().jobs).some((j) => !j.host && !j.n)
  function sessions(i) {
    const list = items(i)
    if (!list) return [0, 1]
    const visible = (v) =>
      v && !v.removed && !v.archived && (!v.parent || visible(list.find((p) => p.id === v.parent)))
    return list.filter((v) => v.n != null && visible(v)).map((v) => v.n)
  }
  const paused = () => offline(api.host)
  const picture = (i, n) =>
    data.botCenter?.[i]?.threads[n]
      ? ic('Bot', 19, 'sub')
      : n === -2
        ? img('forge', 23)
        : i === 0 && n === 0
          ? img('field', 26)
          : ic('MessageSquare', 17, 'mut')
  const action = (k, content, cl = '', title = '', disabled = false) =>
    `<button type="button" data-rx="${k}" class="${cl}"${title ? ' aria-label="' + esc(title) + '" title="' + esc(title) + '"' : ''}${disabled ? ' disabled' : ''}>${content}</button>`
  const devices = createRemoteDevices(api, { action, status, glyph, recent, store, local })
  function live(i, n) {
    return Object.values(store().jobs).find(
      (j) => j.host === i && j.n === n && j.state === 'running'
    )
  }
  const active = () => Object.values(store().jobs).filter((j) => j.state === 'running')
  function tasks() {
    const rows = active().map((j) => [j.host, j.n, '运行中', 'blue'])
    const issue = data.turns?.['0-0']?.issue
    if (issue) rows.unshift([0, 0, issue === 'conflict' ? '待协调' : '待恢复', 'orange'])
    if (data.verification) rows.unshift([1, 0, '待验证', 'orange'])
    if (pending()) rows.unshift([0, -2, '待审批', 'orange'])
    if (!api.stopped && sessions(0).includes(0) && !live(0, 0)) rows.push([0, 0, '运行中', 'blue'])
    for (const [i, s] of Object.entries(data.botCenter || {})) {
      for (const [n, t] of Object.entries(s.threads)) {
        if (t.active && !live(+i, +n)) rows.push([+i, +n, '运行中', 'blue'])
      }
    }
    for (const job of Object.values(store().jobs).toReversed()) {
      if (job.unread && !rows.some(([i, n]) => i === job.host && n === job.n))
        rows.push([job.host, job.n, '已完成', 'green'])
    }
    return rows.filter(([i]) => devices.visible(i))
  }
  function badge() {
    const waiting = tasks().filter((r) => r[3] === 'orange')
    const count = waiting.length
    if (!count) return ''
    const [i, n, label] = waiting[0]
    const target = count === 1 ? `data-rx="task:${i}:${n}"` : ''
    const hint =
      count === 1 ? hostName(i) + ' · ' + label + ' · ' + esc(where(i, n)[2]) : count + ' 项待处理'
    return `<span class="nx-badge" ${target} title="${hint}">${count}</span>`
  }
  function read(i, n) {
    for (const j of Object.values(store().jobs)) if (j.host === i && j.n === n) delete j.unread
  }
  function banner(phone = false) {
    const j = Object.values(store().jobs)
      .toReversed()
      .find((x) => x.unread)
    if (!j) return ''
    const id = phone ? 'phone:notify' : 'task:' + j.host + ':' + j.n
    return action(
      id,
      ic('CircleCheck', 18, 'green') +
        stack('任务已完成 · ' + hostName(j.host), esc(where(j.host, j.n)[2])) +
        fill +
        ic('ArrowUpRight', 15, 'mut'),
      'nx-notification fl',
      '查看已完成的任务'
    )
  }
  function taskList(rows, mini = false) {
    return rows
      .map(([i, n, title, tone]) =>
        action(
          'task:' + i + ':' + n,
          picture(i, n) +
            stack(
              esc(where(i, n)[2]),
              hostName(i) + ' · ' + (n === -2 ? 'Forge' : esc(where(i, n)[0]))
            ) +
            fill +
            `<small class="${tone}">${dot(tone)}${title}</small>` +
            (mini ? '' : ic('ChevronRight', 14, 'mut')),
          'rx-task fl'
        )
      )
      .join('')
  }
  function hostMenu() {
    const rows = tasks()
    const waiting = rows.filter((r) => r[3] === 'orange')
    const rest = rows.filter((r) => r[3] !== 'orange')
    return `<div class="pop hostmenu rx-menu" role="dialog" aria-label="切换主机">
      <div class="fl caption-label">我的电脑${fill}<small>${devices.ids().filter((i) => status(i) !== '离线').length} 台在线</small></div>
      <div class="hd-list">${devices.rows()}</div>
      ${action('add-host', ic('Plus', 16) + '添加远程设备', 'mi hd-add')}
      ${waiting.length ? line + '<div class="caption-label">待处理 · ' + waiting.length + '</div>' + taskList(waiting, true) : ''}
      ${rest.length ? line + '<div class="caption-label">跨设备任务 · ' + rest.length + '</div>' + taskList(rest.slice(0, 2), true) : ''}
      ${line}${btn('page:devices', ic('MonitorSmartphone', 16) + '连接配置' + fill + (rest.length > 2 ? '<small>全部任务</small>' : '') + ic('ChevronRight', 14, 'mut'), 'mi')}
    </div>`
  }
  function path(i) {
    const isLocal = i === local
    return `<div class="rx-path ${offline(i) ? 'lost' : ''}">
      <div>${ic('Laptop', 25)}<b>MacBook Pro</b><small>${isLocal ? '本机执行' : '当前控制端'}</small></div>
      ${
        isLocal
          ? ''
          : `<div class="rx-route"><span>${status(i) === '离线' ? '等待连接' : '已连接'}</span><i></i><small>${status(i)}</small></div>
      <div>${ic(hosts[i][3], 25)}<b>${hostName(i)}</b><small>执行主机</small></div>`
      }
    </div>`
  }
  function center() {
    const h = api.host,
      rows = tasks()
    return `<section class="ba-center rx-devices">
      <header class="fl ba-bar">${btn('open:workbench', ic('ArrowLeft', 15) + '返回会话', 'ba-link')}${ic('ChevronRight', 12, 'mut')}<span class="el">${esc(api.curr())}</span>${fill}
      ${action('theme', ic(data.theme === 'light' ? 'Sun' : 'Moon', 16), 'ib', '切换外观')}${ib('open:workbench', 'X', '关闭连接配置')}</header>
      <div class="ba-scroll" data-scroll="rx-devices"><div class="ba-wrap">
      <div class="ba-heading fl">${ic('MonitorSmartphone', 20)}<h1>连接配置</h1>${fill}${action('pair', ic('Smartphone', 15) + '连接手机', 'contrast')}</div>
      ${path(h)}
      <div class="ba-sub fl">我的电脑${fill}<small>${devices.ids().length} 台</small></div>
      <div class="rx-table">${hosts
        .map(([name], i) =>
          !devices.visible(i)
            ? ''
            : `<div class="rx-device" data-device="${i}">
      ${action('info:' + i, glyph(i, 18) + stack(name, labels[i] ?? 'Linux'), 'fl rx-name')}
      <span class="el">${esc(recent(i))}</span>
      <small class="${status(i) === '离线' ? 'orange' : 'mut'}">${status(i)}</small>
      ${status(i) === '离线' ? action('retry:' + i, '重新连接', 'ba-soft') : i === h ? action('info:' + i, '正在使用' + ic('ChevronRight', 13), 'rx-current green') : btn('host:' + i, i === local ? '切回本机' : '切换主机', 'ba-soft')}</div>`
        )
        .join('')}</div>
      <div class="ba-sub fl">移动设备${fill}${store().phones ? btn('open:mobile', '在手机上继续' + ic('ArrowUpRight', 13), 'ba-link') : ''}</div>
      <div class="fl rx-mobile-row">${ic('Smartphone', 18, 'sub')}${store().phones ? stack(phoneName, store().pausedAccess ? '已暂停远程访问' : 'MacBook Pro · Tailscale 直连 · 18 ms') + fill + '<small class="green">' + dot() + '已配对</small>' + action('revoke', '解除配对', 'ba-link') : stack('尚未配对手机', '用手机相机扫描二维码') + fill + action('pair', '连接手机', 'ba-soft')}</div>
      ${rows.length ? `<div class="ba-sub fl">跨设备任务 <small>${rows.length}</small></div>${taskList(rows)}` : ''}
      </div></div></section>`
  }
  function showCode() {
    code = String(Math.floor(100000 + Math.random() * 900000))
    expires = Date.now() + 300000
    layer = 'code'
    error = ''
  }
  function pairView() {
    const expiry = `<div class="fl rx-expiry">${ic('Clock3', 13)}<span data-expiry></span>${fill}${action('refresh', ic('RefreshCcw', 13) + '刷新二维码', 'ba-link')}</div>`
    if (layer === 'request')
      return `<div class="rx-pair-head fl">${ic('Smartphone', 22)}${stack(phoneName, 'iOS · Tailscale')}${fill}${ic('ArrowRight', 16, 'mut')}${fill}${ic('Laptop', 22)}${stack('MacBook Pro', '本机')}</div>
      <p>核对手机上的六位数字。允许后，这台手机可查看本机会话、发送任务和审批命令。文件写入仍需在电脑确认。</p>
      <div class="rx-digits">${code
        .split('')
        .map((v) => '<b>' + v + '</b>')
        .join('')}</div>${expiry}`
    if (layer === 'help')
      return `<div class="ts-checks">
      <div>${ic('CircleCheck', 18, 'green')}${stack('电脑已连接 Tailscale', 'MacBook Pro · 私网 HTTPS 已就绪')}</div>
      <div>${ic('Smartphone', 18)}${stack('检查手机上的 Tailscale', '打开应用，登录同一私网，打开 VPN 开关。')}</div>
      <div>${ic('ShieldCheck', 18)}${stack('检查访问权限', '若仍打不开，请让管理员允许手机访问这台电脑的 HTTPS 服务。')}</div></div>`
    return `<div class="ts-ready fl">${dot()} Tailscale 已连接${fill}<small>MacBook Pro</small></div>
      <div class="ts-qr">${img('pairDemo', 174)}</div>
      <p class="ts-guide">手机连接同一 Tailscale 网络后，用相机扫码。<br>在电脑上核对并允许配对。</p>
      ${expiry}`
  }
  function accessPanel() {
    const config = store()
    const enabled = !config.pausedAccess
    const toggle = (op, name, checked) =>
      `<button class="rx-toggle" data-rx="${op}" role="switch" aria-checked="${checked}" aria-label="${name}"><i></i></button>`
    const row = (icon, title, note, control) =>
      `<div class="fl rx-access-row">${ic(icon, 16, 'mut')}${stack(title, note)}${fill}${control}</div>`
    const here = target === local
    const active = config.mobileTarget === target
    const host = here ? '本机' : esc(hostName(target))
    const computer = here
      ? row(
          'Monitor',
          '允许远程访问',
          enabled ? 'Tailscale · 100.85.21.4' : '通过 Tailscale 接受其他电脑的配对请求。',
          toggle('toggle-access', '允许远程访问', enabled)
        )
      : `<p>要管理「${host}」的电脑访问权限和已授权设备，请在该电脑上打开「远程访问」。</p>`
    const mobile = row(
      'Smartphone',
      '手机控制',
      active ? '等待手机连接 · 30 分钟内有效' : `通过 SSH 临时控制${host}，有效期 30 分钟。`,
      toggle('toggle-phone', '手机控制', active)
    )
    const details = active
      ? '<p>手机通过 SSH 连接此电脑，设置本地端口转发后打开一次性链接。</p>'
      : ''
    const paired = config.phones
      ? row('Smartphone', phoneName, '已授权', action('revoke', '撤销授权', 'ba-soft'))
      : '<p>暂无授权设备</p>'
    return (
      computer +
      mobile +
      details +
      (here
        ? `<div class="fl rx-access-row">${ic('ShieldCheck', 16, 'mut')}<b>已授权设备</b></div>${paired}`
        : '')
    )
  }
  function modal() {
    if (!layer) return ''
    let title = '',
      content = '',
      footer = ''
    if (layer === 'access') {
      title = '远程访问'
      content = accessPanel()
    } else if (layer === 'info') {
      title = '设备详情'
      const link =
        target === local
          ? '本机'
          : offline(target)
            ? '离线'
            : target === 2
              ? 'Tailscale 中继 · DERP'
              : 'Tailscale 直连'
      content = `<div class="ts-details">${[
        ['设备名称', esc(hostName(target))],
        ['系统', labels[target] || 'Linux'],
        ['连接方式', link],
        ['延迟', target === local || offline(target) ? '—' : status(target)]
      ]
        .map(
          ([key, value]) =>
            '<div class="fl"><span>' + key + '</span>' + fill + '<b>' + value + '</b></div>'
        )
        .join('')}</div>`
    } else if (layer === 'paused') {
      title = '允许远程访问'
      content =
        '<p>开启后，已授权的设备可通过 Tailscale 私网访问本机。仅在私网内提供 HTTPS 服务。</p>'
      footer = action('close', '取消', 'quiet') + action('enable', '允许并继续', 'contrast')
    } else if (layer === 'revoke') {
      title = '解除与手机的配对？'
      content = `<p>${phoneName} 将无法再控制 MacBook Pro。正在执行的任务会继续运行。</p>`
      footer = action('close', '取消', 'quiet') + action('remove', '解除配对', 'ba-danger')
    } else {
      const request = layer === 'request'
      title = request ? '确认配对' : layer === 'help' ? '扫码打不开？' : '连接手机'
      content = pairView()
      footer = request
        ? action('reject', '拒绝', 'quiet') + action('accept', '允许配对', 'contrast')
        : layer === 'help'
          ? action('refresh', '重新检测', 'contrast')
          : action('help', '扫码打不开？', 'ba-link') +
            fill +
            (duet
              ? '<span class="rx-wait fl">示例二维码</span>'
              : action('scan', '模拟扫码', 'contrast'))
    }
    return `<div class="ba-shade rx-shade"><section class="ba-sheet rx-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header class="fl">${ic(layer === 'info' ? 'Monitor' : 'ShieldCheck', 17)}<b>${esc(title)}</b>${fill}${action('close', ic('X', 16), 'ib', '关闭')}</header>
    <div class="ba-form">${content}</div>${footer ? `<footer class="fl">${footer}</footer>` : ''}</section></div>`
  }
  function approval(mobile = false) {
    const allowed = data.approval === '已允许',
      done = !pending()
    const result = done
      ? allowed
        ? '已允许一次'
        : data.approval === '已拒绝'
          ? '已拒绝'
          : '已取消'
      : '待审批'
    return `<div class="rx-ask">
      <div class="fl rx-ask-top">${img('forge', 22)}<b>Forge</b><small>10:48</small>${fill}<span class="${done ? (allowed ? 'green' : 'mut') : 'orange'}">${dot(done ? (allowed ? 'green' : 'mut') : 'orange')}${result}</span></div>
      <p>已读取构建脚本。需要在 Mac mini 上运行一次生产构建，产物将写入 dist 目录。</p>
      <div class="rx-command"><div class="fl">${ic('SquareTerminal', 15)}运行命令${fill}<small>Mac mini</small></div><code><span>❯</span> pnpm build</code></div>
      <div class="rx-ask-path fl">${ic('FolderOpen', 14)}${esc(address(0, 0))}</div>
      ${
        done
          ? `<div class="rx-receipt fl">${ic('Check', 15)}${data.decidedBy || 'MacBook Pro'} · ${result}</div>${allowed ? `<output>✓ 42 modules transformed.<br>✓ built in 2.4s</output>` : ''}`
          : `<div class="rx-allow fl">${ic('ShieldCheck', 14)}<small>仅本次执行</small>${fill}${action('deny:' + (mobile ? 'phone' : 'desktop'), '拒绝', 'quiet')}${action('allow:' + (mobile ? 'phone' : 'desktop'), '允许一次', 'contrast')}</div>`
      }
    </div>`
  }

  function begin(i, n, index, fromPhone = false) {
    const id = i + ':' + n + ':' + index
    const job = {
      host: i,
      n,
      index,
      id,
      source: fromPhone ? 'iPhone' : 'MacBook Pro',
      state: 'running',
      start: Date.now()
    }
    store().jobs[id] = job
    if (i === 0 && n === 0) api.stopCheck()
    const thread = data.botCenter?.[i]?.threads[n]
    if (thread) thread.active = false
    return job
  }
  function resultFor(i, n, index) {
    const message = api.messages(i, n)[index] || ''
    if (i === 0 && n === 0) {
      if (message.includes('清单'))
        return ['整理检查结果', '已核对三项。小屋完整可见，标题没有遮挡，封面没有横向溢出。']
      if (message.includes('平板'))
        return ['browser_resize 1024 × 768', '平板横屏下标题靠左下，与小屋保持足够间距。']
      if (message.includes('裁切'))
        return ['read_file  home.css', '封面采用自适应裁切，焦点保持在小屋附近。']
    }
    const chat = n < 0 || (n >= 2 && n < 10)
    const command = chat
      ? '整理对话记录'
      : n === 0 && i === 0
        ? 'browser_resize 390 × 844'
        : i === 2
          ? 'pnpm test archive'
          : 'pnpm check'
    const result = chat
      ? '已整理本次对话的要点，后续可以在这里继续。'
      : i === 0 && n === 0
        ? '手机端检查完成，标题与小屋没有重叠。'
        : i === 2
          ? '归档筛选检查完成，年份与地点可以组合筛选。'
          : '检查完成，未发现新的问题。'
    return [command, result]
  }
  function records(i, n, index) {
    const job = store().jobs[i + ':' + n + ':' + index]
    if (!job) return []
    const [command, result] = resultFor(i, n, index)
    return [
      ...(job.instructions || []).map((t) => ['你', t]),
      ['工具', command],
      ...(job.state === 'done' ? [['Agent', result]] : [])
    ]
  }
  function feedback(i, n, index) {
    const j = store().jobs[i + ':' + n + ':' + index]
    if (!j) return ''
    const busy = j.state === 'running',
      done = j.state === 'done'
    const [command, result] = resultFor(i, n, index)
    return `<div class="rx-update">
    <div class="fl">${ic(busy ? 'LoaderCircle' : done ? 'CircleCheck' : 'Square', 14, busy ? 'spin blue' : done ? 'green' : 'mut')}<b>${hostName(i)}</b> · ${busy ? '执行中' : done ? '已完成' : '已停止'}${fill}<small>来自 ${j.source}</small></div>
    <div class="rx-run fl"><code>${command}</code>${fill}${busy ? action('cancelJob:' + j.id, '停止', 'ba-link', '', offline(i)) : done ? '<small>3.6 s</small>' : action('again:' + j.id, '重试', 'ba-link', '', offline(i) || !!live(i, n))}</div>
    ${done ? '<p>' + result + '</p>' : ''}</div>`
  }
  function sync() {
    clearTimeout(busyTimer)
    const jobs = active()
    if (!jobs.length) return
    busyTimer = setTimeout(
      () => {
        const now = Date.now()
        const anchored = [...main.querySelectorAll('.messages,.rx-feed')]
          .filter((el) => el.scrollHeight - el.clientHeight - el.scrollTop < 32)
          .map((el) => el.dataset.scroll)
        for (const j of jobs)
          if (j.state === 'running' && now - j.start >= 3600) {
            j.state = 'done'
            api.completed(j)
          }
        repaint()
        for (const el of main.querySelectorAll('.messages,.rx-feed')) {
          if (anchored.includes(el.dataset.scroll)) el.scrollTop = el.scrollHeight
        }
      },
      Math.max(20, Math.min(...jobs.map((j) => j.start + 3600)) - Date.now())
    )
  }
  function reconnect(i) {
    if (retry != null || !offline(i)) return
    if (layer === 'info') layer = ''
    store().connecting = i
    retry = setTimeout(() => {
      retry = null
      delete store().connecting
      delete store().lost[i]
      repaint()
      toast('已连接 ' + hostName(i) + '，草稿已保留')
    }, 1150)
  }
  function repaint(tail = false) {
    const el = document.activeElement
    const editing = el?.tagName === 'TEXTAREA' || el?.tagName === 'INPUT'
    const sel = editing ? [el.id, el.selectionStart, el.selectionEnd] : null
    render()
    if (sel && sel[0]) {
      const active = document.getElementById(sel[0])
      if (active) {
        active.focus({ preventScroll: true })
        active.setSelectionRange(sel[1], sel[2])
      }
    }
    if (tail) {
      const feed = main.querySelector('.rx-feed')
      if (feed) feed.scrollTop = feed.scrollHeight
      if (!main.querySelector('.rx-continue')) {
        const desk = main.querySelector('.messages')
        if (desk) desk.scrollTop = desk.scrollHeight
      }
    }
  }
  function after() {
    devices.after()
    const tip = main.querySelector('[data-expiry]')
    clearInterval(clock)
    if (tip) {
      const tick = () => {
        const seconds = Math.max(0, Math.ceil((expires - Date.now()) / 1000))
        tip.textContent = seconds
          ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' 后过期'
          : '已过期，请刷新二维码'
        if (!seconds) {
          clearInterval(clock)
          if (layer === 'request' || (layer === 'code' && !error)) {
            layer = 'code'
            error = '二维码已过期'
            render()
          }
        }
      }
      clock = setInterval(tick, 1000)
      tick()
    }
    if (paused() && !manager) {
      for (const el of main.querySelectorAll(
        '.middle .send,.middle .rx-allow button,.ws-reply .send,.middle .pi-send,.middle [data-act="stop"],.middle [data-ba^="stop "],.middle [data-ba^="retry"]'
      ))
        el.disabled = true
      main.querySelector('#draft')?.setAttribute('placeholder', '离线中，草稿保存在当前会话')
    }
    if (duet) phone.after()
    sync()
  }
  function notice() {
    if (!paused()) return ''
    const trying = store().connecting === api.host
    return `<div class="rx-offline fl" role="status">${ic(trying ? 'LoaderCircle' : 'CircleAlert', 15, trying ? 'spin' : '')}<span>${hostName(api.host)} ${trying ? '正在重新连接…' : '连接中断 · 草稿已保留'}</span>${fill}${trying ? '' : action('retry:' + api.host, '重新连接', 'ba-link')}</div>`
  }
  const phone =
    duet &&
    createRemotePhone({
      ...api,
      store,
      banner,
      read,
      where,
      sessions,
      currentSession,
      address,
      hostName,
      action,
      pending,
      live,
      status,
      approval,
      feedback,
      begin,
      repaint,
      pairing: () => ({ code, error, layer, expires }),
      request(value) {
        if (layer !== 'code' || value !== code || Date.now() >= expires) {
          error = '请刷新电脑上的二维码'
          return
        }
        layer = 'request'
        error = ''
      }
    })
  function preset() {
    if (restoredStore === store()) return
    restoredStore = store()
    delete store().connecting
    if (board === 'resume-remote') {
      layer = 'info'
      target = api.host
    }
    if (board === 'remote-offline') {
      disconnect(api.host)
      api.setDraft('继续检查小屏布局，保留当前的裁切位置。')
    }
    if (board === 'pair-device' || board === 'pair-confirm') {
      previousPair = store().phones
      store().phones = false
      showCode()
      if (board === 'pair-confirm') layer = 'request'
      if (store().pausedAccess) layer = 'paused'
    }
    if (duet) phone.preset()
  }
  function display() {
    let html = modal() + devices.modal()
    if (duet) html += phone.view()
    return html
  }
  function handle(k) {
    const [op, option, value] = k.split(':'),
      i = Number(option)
    if (devices.run(op, i)) return
    if (op === 'task') {
      read(i, Number(value))
      layer = ''
      api.jump(i, Number(value))
      if (api.messages(i, Number(value)).length) {
        const area = main.querySelector('.messages')
        if (area) area.scrollTop = area.scrollHeight
      }
      return
    }
    if (op === 'access') {
      target = i
      layer = 'access'
    }
    if (op === 'toggle-phone')
      store().mobileTarget = store().mobileTarget === target ? null : target
    if (op === 'toggle-access') store().pausedAccess = !store().pausedAccess
    if (op === 'enable') {
      store().pausedAccess = false
      layer = ''
      if (!store().phones) showCode()
      toast('已允许远程访问')
    }
    if (op === 'help') layer = 'help'
    if (op === 'scan' && layer === 'code' && Date.now() < expires) layer = 'request'
    if (op === 'pair') {
      if (!duet && main.parentElement.querySelector('[data-remote="pair-device"]'))
        return api.go('pair-device')
      previousPair = store().phones
      store().phones = false
      showCode()
      if (store().pausedAccess) layer = 'paused'
    }
    if (op === 'theme') data.theme = data.theme === 'light' ? 'dark' : 'light'
    if (op === 'info') {
      target = i
      layer = 'info'
    }
    if (op === 'revoke') layer = 'revoke'
    if (op === 'remove') {
      store().phones = false
      delete store().phoneView
      layer = ''
      toast('已解除配对')
    }
    if (op === 'disconnect') {
      disconnect(i)
      layer = ''
    }
    if (op === 'retry') reconnect(i)
    if (op === 'close') {
      if (['code', 'request', 'help'].includes(layer)) {
        store().phones = previousPair
        layer = ''
        if (manager && duet) return api.go('devices')
      }
      layer = ''
    }
    if (op === 'accept' && layer === 'request') {
      if (Date.now() >= expires) {
        layer = 'code'
        error = '二维码已过期'
      } else {
        store().phones = true
        layer = ''
        toast('已与手机配对')
      }
    }
    if (op === 'reject') {
      showCode()
      error = '电脑已拒绝本次请求'
    }
    if (op === 'refresh') showCode()
    if (['allow', 'deny'].includes(op) && pending() && !offline(0)) {
      data.approval = op === 'allow' ? '已允许' : '已拒绝'
      data.decidedBy = option === 'phone' ? 'iPhone' : 'MacBook Pro'
    }
    if (op === 'cancelJob' || op === 'again') {
      const job = store().jobs[k.slice(op.length + 1)]
      if (job && !offline(job.host) && op === 'cancelJob' && job.state === 'running')
        job.state = 'stopped'
      if (
        job &&
        job.state === 'stopped' &&
        op === 'again' &&
        !live(job.host, job.n) &&
        !offline(job.host)
      ) {
        job.state = 'running'
        job.start = Date.now()
      }
    }
    if (op === 'phone') return phone.handle(option, value)
    render()
  }
  root.addEventListener(
    'click',
    (e) => {
      const hit = e.target.closest('[data-rx]')
      if (hit) {
        e.stopImmediatePropagation()
        e.preventDefault()
        handle(hit.dataset.rx)
      } else if (e.target.closest('.hd-sheet')) {
        e.stopImmediatePropagation()
      } else if (e.target.classList.contains('rx-shade')) {
        e.stopImmediatePropagation()
        handle('close')
      } else if (e.target.classList.contains('rx-backdrop')) {
        e.stopImmediatePropagation()
        phone.handle('close')
      } else if (e.target.closest('.rx-phone')) e.stopImmediatePropagation()
    },
    true
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing) return
      if (duet && phone.keydown(e)) {
        e.stopImmediatePropagation()
        e.preventDefault()
        return
      }
      const menu = main.querySelector('.rx-menu')
      if (menu && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault()
        e.stopImmediatePropagation()
        const options = Array.from(menu.querySelectorAll('button'))
        const i = options.indexOf(document.activeElement)
        options[
          i === -1
            ? e.key === 'ArrowDown'
              ? 0
              : options.length - 1
            : (i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
        ].focus()
      } else if (layer && e.key === 'Escape') {
        e.stopImmediatePropagation()
        e.preventDefault()
        handle('close')
      } else if (layer && e.key === 'Tab') {
        const choices = [
          ...main.querySelectorAll('.rx-dialog button,.rx-phone button,.rx-phone input')
        ].filter((c) => !c.disabled)
        const j = choices.indexOf(document.activeElement)
        if (j === -1 || (e.shiftKey ? j === 0 : j === choices.length - 1)) {
          e.preventDefault()
          e.stopImmediatePropagation()
          ;(e.shiftKey ? choices.at(-1) : choices[0])?.focus()
        }
      }
    },
    true
  )
  function handoff() {
    const selected = store().phoneView
    if (!selected || !store().phones || manager || (!duet && board !== 'workbench')) return ''
    const { host, n } = selected
    if (host === api.host && n === api.session) return ''
    if ((n === 0 || n === 1 || n >= 10) && !sessions(host).includes(n)) return ''
    const label = hostName(host) + ' · ' + where(host, n)[2]
    return action(
      'task:' + host + ':' + n,
      ic('Smartphone', 15) + stack('接续手机会话', esc(label)) + fill + ic('ArrowUpRight', 14),
      'rx-continue fl',
      '接续手机会话 · ' + label
    )
  }
  return {
    manager,
    duet,
    handoff,
    replacedCheck,
    display,
    preset,
    after,
    center,
    hostMenu,
    syncDevices: devices.sync,
    badge,
    banner,
    read,
    notice,
    approval,
    paused,
    glyph,
    live,
    feedback,
    records,
    begin,
    onSwitch() {
      layer = ''
      main.classList.remove('rx-changing')
      if (!manager) {
        void main.offsetWidth
        main.classList.add('rx-changing')
      }
    }
  }
}

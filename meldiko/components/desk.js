;(() => {
  const root = document.querySelector('main')
  const $ = (s) => document.querySelector(s),
    main = $('#mock'),
    board = root.dataset.page,
    secondary = root.classList.contains('settings')
  const data = secondary ? ui.state : { flags: {}, theme: 'dark' }
  const stateInput = $('#journey').elements.review
  const images = Object.fromEntries(
    [...document.querySelectorAll('[data-asset]')].map((i) => [i.dataset.asset, i.src])
  )
  const accountInfo = usageData
  let page = secondary ? root.dataset.current : '',
    pop = '',
    side = true,
    right = true,
    wide = false,
    tool = 'preview',
    tools = ['diff', 'preview']
  let details = {},
    drafts = {},
    host = 0,
    session = 0,
    account = 0,
    model = 0,
    level = 2,
    permit = 0,
    stopped = false,
    phone = false,
    fold = {},
    extra = '',
    toastTimer,
    slide = 0,
    sent = {},
    scrollMemo = {},
    st = {},
    modelOpen = null
  const levels = accountInfo.levels
  const accounts = []
  function syncAccounts() {
    accountInfo.syncSources(data)
    accountInfo.profiles.forEach((n, i) => {
      const b = accountInfo.brands[i]
      accounts[i] = [
        esc(data.accounts?.aliases?.[i] || n),
        accountInfo.plans[i],
        ['gpt', 'claude', 'gem', 'relay'][b],
        accountInfo.modelSet[i][0],
        accountInfo.tools[i],
        accountInfo.quota[i].replace('剩余 ', ''),
        i >= 4 ? 'mut' : ['green', 'orange', 'green', 'sub'][b],
        accountInfo.resets[i]
      ]
    })
  }
  const cli = accountInfo.cli
  const defaultModel = () => data.accounts?.base || [0, 0, 2]
  const sampleId = +root.dataset.number
  const inComposer = [9, 10, 21, 22].includes(sampleId)
  const chartData = accountInfo.stat(accountInfo.seedState()).values
  const total = (k, n) =>
    Array.from({ length: n }, (_, i) =>
      k === 'mcp'
        ? (i !== 3 || data.connected) && data.flags['srv-' + i] !== false
        : (data.flags['skill-' + i] ?? i !== 4)
    ).filter(Boolean).length

  const ic = (n, z = 16, cl = '') =>
    `<svg aria-hidden="true" class="ico ${cl}" width="${z}" height="${z}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><use href="#ic${n}"/></svg>`
  const img = (n, z = 20, cl = '') =>
    `<img src="${images[n]}" width="${z}" height="${z}" class="${n} ${cl}" alt="" draggable="false">`
  const esc = (s) =>
    String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const btn = (id, c, cl = '', tip = '') =>
    `<button type="button" data-act="${id}" class="${cl}" ${tip ? `aria-label="${tip}" title="${tip}"` : ''}>${c}</button>`
  const ib = (id, n, tip, z = 16, cl = '') => btn(id, ic(n, z), 'ib ' + cl, tip)
  const dot = (c = 'green') => `<i class="pin ${c}"></i>`
  const chip = (s, c = '') => `<span class="chip ${c}">${s}</span>`
  const stack = (a, b) => `<span class="stack"><b>${a}</b><small>${b}</small></span>`
  const fill = '<span class="fill"></span>',
    down = ic('ChevronDown', 13, 'mut'),
    more = ic('ChevronRight', 13, 'mut'),
    line = '<div class="menu-rule"></div>'
  const tabs = {
    preview: ['Globe', '页面'],
    diff: ['FileDiff', '变更'],
    terminal: ['SquareTerminal', '终端'],
    files: ['FolderTree', '文件'],
    canvas: ['PenLine', '画布'],
    chat: ['MessageSquare', '临时聊天'],
    start: ['Plus', '新页面']
  }
  const menu = {
    accounts: ['CircleUserRound', '账户管理'],
    usage: ['ChartNoAxesColumn', '用量详情'],
    devices: ['MonitorSmartphone', '连接配置'],
    mcp: ['Cable', 'MCP 集成'],
    skills: ['Layers', 'SKILL 集成']
  }
  const hosts = [
    ['Mac mini', '远程', '12 ms', 'Monitor', 'Field Notes', 'web/portfolio', '冰岛摄影集首页'],
    ['MacBook Pro', '本机', '本机', 'Laptop', 'Nexus', 'main', '工作台交互评审'],
    ['Studio PC', '远程', '28 ms', 'Monitor', 'Studio Index', 'feat/archive', '作品归档筛选']
  ]
  const acctIcon = (i) =>
    `<span class="badge-img l${accountInfo.brands[i]}">${accountInfo.brands[i] === 3 ? ic('ArrowRightLeft', 15) : img(accounts[i][2], 17)}</span>`
  const nativeAvatar = () => acctIcon(0)
  const hostNow = () => hosts[host]
  const chats = (i = host) =>
    [
      ['北欧路线灵感', '整理本周阅读清单', '给作品集取个名字'],
      ['周会备忘', '开发计划'],
      ['拍摄日程', '素材备份']
    ][i] ?? []
  const names = (i = host) => [
    hosts[i][6],
    ['优化图片加载', '统一导航图标', '参考图整理'][i] ?? '项目计划',
    ...chats(i)
  ]
  const curr = () =>
    centerBots.titleFor(session) ??
    workspace.active()?.name ??
    (session === -1 ? '新对话' : session === -2 ? '检查首页构建' : names()[session] || names()[0])
  const key = () => host + '-' + session
  const running = (n = session) => !!remote.live(host, n) || centerBots.isRunning(n)
  function stopTask(n) {
    if (remote.paused()) return
    const job = remote.live(host, n)
    if (job) job.state = 'stopped'
    else centerBots.stop(n)
  }
  const smallSpark = (i = 0, w = 64, h = 21) => {
    const a = chartData.map((n) => 2 + (26 * n) / Math.max(...chartData))
    return `<svg width="${w}" height="${h}" viewBox="0 0 100 30" preserveAspectRatio="none" class="rail-spark" aria-hidden="true"><polyline stroke-width="1.2" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke" stroke="currentColor" points="${a.map((n, j) => `${(j * 100) / 29},${30 - a[(j + i * 5) % a.length]}`).join(' ')}"/></svg>`
  }
  function rail() {
    const [hn, ht] = hostNow()
    const section = (n, title, k, items) =>
      `<div class="rail-group"><div class="group-title">${btn('fold:' + n, title + ic(fold[n] ? 'ChevronRight' : 'ChevronDown', 12))}${fill}${n === 'bots' ? ib('open:bots', 'Ellipsis', '管理 Bots', 15) : ''}${n === 'projects' ? workspace.header() : ib('new:' + n, 'Plus', k, 15)}</div>${fold[n] ? '' : items}</div>`
    const row = (i, t, when, indent = 0, icon = 'MessageCircle') =>
      btn(
        'session:' + i,
        (i === 0 && !host && !stopped ? ic('LoaderCircle', 13, 'blue spin') : ic(icon, 14, 'mut')) +
          `<span class="el">${t}</span>` +
          fill +
          `<small>${when}</small>`,
        `r-row in${indent} ${i == session ? 'cur' : ''}`
      )
    const botlist = centerBots.rail()
    const cs =
      (session === -1 ? row(-1, '新对话', '现在') : '') +
      chats()
        .map((n, i) => row(i + 2, n, ['12 分钟', '昨天', '周一'][i]))
        .join('')
    const ts = workspace.list()
    return `<div class="desk-rail" role="navigation" aria-label="工作台"><div class="railhead">${ib('side', 'PanelLeft', '收起侧栏', 17)}</div>${btn('pop:host', `${remote.glyph(host)}<b>${hn}</b>${fill}${remote.badge()}<small>${remote.paused() ? '离线' : ht}</small>${ic('ChevronsUpDown', 14, 'mut')}`, 'hostbtn ' + (pop == 'host' ? 'sel' : ''), '切换主机')}${remote.handoff()}<div class="railbody" data-scroll="rail${host}">${section('bots', 'Bots', '添加 Bot', botlist)}${section('chats', 'Chats', '临时聊天', cs)}${section('projects', '项目', '新建项目', ts)}</div>
<div class="railfoot">${btn('pop:user', img('user', 27) + '<b>' + esc(data.name || 'Linlang') + '</b>' + ic(pop == 'user' ? 'ChevronUp' : 'ChevronDown', 13, 'mut'), 'userbtn ' + (pop == 'user' ? 'sel' : ''), 'Linlang 的账户菜单')}${btn('pop:quota', img('usage', 20), 'ib quota-shortcut ' + (pop == 'quota' ? 'sel' : ''), '查看消费详情')}</div>${['user', 'quota', 'host'].includes(pop) ? railpop() : ''}</div>`
  }
  function railpop() {
    if (pop === 'user') return '<div class="menu-space"></div>'
    if (pop == 'host') return remote.hostMenu()
    if (monitor) return codexResets({ ib, btn, ic, fill }, monitor)
    return spendPanel()
  }
  let monitor = board === 'codex-resets' ? resetReplay() : null
  let spendAccount = -1,
    spendPeriod = 1,
    spendBucket = -1
  function spendPanel() {
    const u = accountInfo
    const last = u.dates.length - 1
    const conversations = [
      '优化图片加载',
      '统一导航图标',
      '作品归档筛选',
      '工作台交互评审',
      '检查首页构建'
    ]
    const periods = ['近 5 小时', '今天', '近 7 天']
    const count = [5, 10, 7][spendPeriod]
    const pad = (n) => String(n).padStart(2, '0')
    const date = (i) => {
      const d = u.dates[i]
      return d.getUTCMonth() + 1 + '/' + d.getUTCDate()
    }
    const group = (r) =>
      spendPeriod === 2
        ? r.i - last + 6
        : r.i !== last
          ? -1
          : spendPeriod === 0
            ? Math.floor(r.minute / 60) - 15
            : Math.floor(r.minute / 120)
    const selected = u.records.filter(
      (r) => group(r) >= 0 && (spendAccount < 0 || r.keys[0] === spendAccount)
    )
    const bars = Array.from({ length: count }, (_, i) => {
      const rows = selected.filter((r) => group(r) === i)
      const hour = spendPeriod === 0 ? 15 + i : i * 2
      const name = spendPeriod === 2 ? date(last - 6 + i) : pad(hour) + ':00'
      const range =
        spendPeriod === 2 ? name : name + '–' + pad(hour + (spendPeriod === 1 ? 2 : 1)) + ':00'
      return {
        name,
        range,
        value: u.sum(rows.map((r) => r.value)),
        sent: u.sum(rows.map((r) => r.sent))
      }
    })
    const peak = Math.max(1, ...bars.map((b) => b.value))
    const rows = selected.filter((r) => spendBucket < 0 || group(r) === spendBucket).toReversed()
    const total = u.sum(rows.map((r) => r.value))
    const input = u.sum(rows.map((r) => r.sent))
    const summary = (sent, out) => `<span class="spend-legend">输入 <b>${u.locale(sent)}</b></span>
      <span class="spend-legend out">输出 <b>${u.locale(out)}</b></span>`
    return `<section class="pop quotamenu" role="dialog" aria-label="消费详情">
      <header><strong>消费详情</strong>${fill}
      <label class="spend-filter">${spendAccount < 0 ? '全部账户' : accounts[spendAccount][0]}${down}
        <select aria-label="筛选账户"><option value="-1">全部账户</option>${accounts.map(([name], i) => `<option value="${i}" ${spendAccount === i ? 'selected' : ''}>${name}</option>`).join('')}</select>
      </label>${ib('pop:quota', 'X', '关闭消费详情', 16)}</header>
      <div class="spend-period">${periods.map((label, i) => `<button data-act="spend-period:${i}" aria-pressed="${spendPeriod === i}">${label}</button>`).join('')}</div>
      <div class="spend-amount"><strong>${u.locale(total)}</strong> Tokens${fill}
        ${spendBucket < 0 ? rows.length + ' 笔' : btn('spend-bucket:-1', bars[spendBucket].range + ic('X', 12), '', '清除时段筛选')}</div>
      <div class="spend-split">${summary(input, total - input)}</div>
      <div class="spend-bars">${bars
        .map(({ value, name, range, sent }, i) => {
          const label = range + ' · ' + u.locale(value) + ' Tokens'
          const tick = spendPeriod === 1 ? name.slice(0, 2) : name
          return `<button data-act="spend-bucket:${i}" title="${label}" aria-label="${label}" aria-pressed="${spendBucket === i}" ${value ? '' : 'disabled'}>
          <span class="spend-column" style="height:${value ? Math.max(4, (58 * value) / peak) : 2}px">
          <span style="height:${value ? (100 * sent) / value : 0}%"></span></span>${tick}</button>`
        })
        .join('')}</div>
      <div class="spend-head">消费记录${fill}<span>Tokens</span></div>
      <div class="spend-log">${
        rows
          .map(({ i, minute, keys: [a, m, p, b, h], value, sent }) => {
            const time = pad(Math.floor(minute / 60)) + ':' + pad(minute % 60)
            return `<details><summary>${acctIcon(a)}
          <span class="spend-model"><b>${u.models[m]}</b><small>${accounts[a][0]} · ${u.allNames[2][p]}</small></span>
          <time>${spendPeriod === 2 ? date(i) + ' ' : ''}${time}</time><b>${u.locale(value)}</b>${more}</summary>
          <div class="spend-breakdown"><b>${conversations[p]}</b> · ${u.allNames[3][b]} · ${u.allNames[4][h]}<div class="spend-split">${summary(sent, value - sent)}</div></div>
        </details>`
          })
          .join('') || '<p>这段时间没有消费记录</p>'
      }</div>
      <div class="reset-links">
      ${btn('reset-view:open', ic('Clock3', 15) + 'Codex 重置雷达' + ic('ChevronRight', 14))}
      ${btn('page:usage', '完整用量分析' + ic('ArrowUpRight', 14))}
      </div>
    </section>`
  }
  function headControls() {
    return `<div class="traffic"><div><i></i><i></i><i></i></div></div>`
  }
  const actions = [
    [
      'FolderSearch',
      '读取项目',
      '3 个文件',
      '1.1 s',
      0,
      1.1,
      'blue',
      'read_file  src/pages/Home.tsx\nread_file  src/styles/home.css\nread_file  src/data/journal.ts'
    ],
    [
      'Image',
      '分析图片',
      'iceland-red-house.jpg',
      '0.6 s',
      1.1,
      0.6,
      'purple',
      'identify  public/iceland-red-house.jpg\n700 × 700 px · 焦点 (0.71, 0.66)'
    ],
    [
      'FilePenLine',
      '修改文件',
      'Home.tsx',
      '1.4 s',
      1.7,
      1.4,
      'blue',
      'apply_patch  src/pages/Home.tsx\n+24  −11   ·   封面结构与地点信息'
    ],
    [
      'FilePenLine',
      '修改文件',
      'home.css',
      '1.1 s',
      3.1,
      1.1,
      'blue',
      'apply_patch  src/styles/home.css\n+18  −5   ·   图片焦点与标题渐变'
    ],
    [
      'SquareTerminal',
      '执行命令',
      'pnpm build',
      '2.4 s',
      4.2,
      2.4,
      'orange',
      '$ pnpm build\nvite build  ·  42 modules transformed\ndist/index.html     1.48 kB\n✓ built in 2.4s'
    ],
    [
      'Globe',
      '浏览器',
      '390 × 844',
      '1.0 s',
      6.6,
      1,
      'green',
      'browser_navigate  http://localhost:5173\nbrowser_resize  390 × 844\nbrowser_take_screenshot  mobile.png'
    ]
  ]
  function trace(i, chart = false) {
    const [icon, title, file, time, start, duration, color, raw] = actions[i],
      open = details[i],
      busy = i == 5 && running(),
      c = busy ? 'blue' : color
    return `<div class="tracerow">${btn('log:' + i, ic(busy ? 'LoaderCircle' : icon, 14, busy ? 'spin blue' : 'mut') + `<span>${chart && i >= 2 && i <= 4 ? file : busy && !chart ? '正在检查手机端布局' : title}</span>` + (!chart ? `<span class="file el">${file}</span>` + (i == 4 ? ic('Check', 13, 'green') : '') + fill : '') + (chart ? `<div class="bartrack"><i class="${c} ${busy ? 'pulsing' : ''}" style="left:${(start / 8) * 100}%;width:${(duration / 8) * 100}%"></i></div>` : '') + `<small>${busy ? '运行中' : time}</small>` + ic(open ? 'ChevronDown' : 'ChevronRight', 12, 'mut'), 'step ' + (chart ? 'chartstep' : '') + (busy ? ' active' : ''))}${open ? `<div class="logtext"><pre>${esc(raw)}</pre>${btn('tab:' + (i < 2 ? 'files' : i < 4 ? 'diff' : i == 4 ? 'terminal' : 'preview'), ['文件', '文件', '变更', '变更', '终端', '页面'][i] + ic('ArrowUpRight', 13), 'micro')}</div>` : ''}</div>`
  }
  function flowChart() {
    return `<div class="waterfall"><div class="waterhead fl">${ic('ChartGantt', 15)}<b>执行时间线</b><small>6 步</small>${fill}<small>7.6 s</small></div><div class="fl axes"><span>工具调用</span><div>${[0, 2, 4, 6, 8].map((x) => `<small>${x}s</small>`).join('')}</div></div>${actions.map((_, i) => trace(i, true)).join('')}</div>`
  }
  function changes() {
    if (work.restored()) return work.undoRow()
    return `<div class="changes">${btn('logs', '<span class="fl">' + ic('Files', 14) + '已修改 2 个文件</span>' + `<span class="green">+42</span><span class="red">−16</span>${fill}` + ic(details.files ? 'ChevronRight' : 'ChevronDown', 13), 'changeheader')}${
      details.files
        ? ''
        : [
            ['Home.tsx', '+24', '−11', 'src/pages/'],
            ['home.css', '+18', '−5', 'src/styles/']
          ]
            .map(([n, p, m, dir], i) =>
              btn(
                'tab:diff',
                ic(i ? 'Braces' : 'FileCode2', 14, i ? 'purple' : 'blue') +
                  `<span class="el"><span class="mut">${dir}</span>${n}</span>` +
                  fill +
                  `<span class="green">${p}</span><span class="red">${m}</span>${more}`,
                'changerow'
              )
            )
            .join('')
    }${work.undoRow()}</div>`
  }
  function inlineShot() {
    return btn(
      'tab:preview',
      `<div class="shot">${img('field', 200)}<div><span>FIELD NOTES &nbsp;&nbsp; / &nbsp;&nbsp; 01</span><strong>Iceland</strong></div><i>${ic('ArrowUpRight', 16)}</i></div><div class="shottitle fl">${ic('Globe', 14)}Field Notes <small>localhost:5173</small>${fill}打开预览 ${ic('PanelRight', 14)}</div>`,
      'inlineshot'
    )
  }

  const snippets = {
    工作台交互评审: [
      '检查一下账户菜单的层级。',
      '头像和名称都能打开菜单。账户、用量、连接、MCP 和 SKILL 各有一个直接入口，返回时会保留草稿。'
    ],
    作品归档筛选: [
      '按年份和地点整理归档，保留原来的排序。',
      '年份已经放在筛选栏前面，拍摄地点按照片数量排列。切换筛选条件时会保留原来的排序。'
    ],
    优化图片加载: [
      '先找出影响首页加载速度的图片。',
      '首屏最大的资源是冰岛南岸的封面。我会优先加载它，再延迟加载下面的相册。'
    ],
    北欧路线灵感: [
      '推荐一条冰岛南岸的一日摄影路线。',
      '清晨从塞里雅兰瀑布出发，中午到斯科加瀑布，傍晚抵达维克镇的黑沙滩。'
    ],
    整理本周阅读清单: [
      '把本周收藏的文章分个类。',
      '本周的收藏主要集中在三个主题：交互原型、暗色界面和风景摄影。'
    ],
    给作品集取个名字: [
      '想找一个简洁的英文名，能体现旅行记录的感觉。',
      '可以用 Field Notes，像随手写在旅途笔记里的观察。'
    ],
    统一导航图标: ['检查工作台的图标。', '统一了项目、工作树和会话的图标尺寸。'],
    参考图整理: ['把旅途参考图按地点分类。', '已将照片按拍摄地点和日期分组。']
  }
  function seedMessages(n) {
    if (!host && n === 0) {
      const journal = $('#journal')?.content
      const ask = [...(journal?.querySelectorAll('.question') || [])].map(
        (el) => el.innerText?.trim() || el.textContent.trim()
      )
      const replies = [...(journal?.querySelectorAll('p') || [])].map((el) => el.textContent.trim())
      const logs = actions.map((a) => ['工具', a[7]])
      return [
        [
          '你',
          ask[0] || '用这张照片做冰岛系列的封面，保留右下角的小屋。标题放左下，整体像一本旅行杂志。'
        ],
        ['Codex', replies[0] || '我先看一下首页和原图比例，确认不同屏幕上都能看清小屋。'],
        ...logs.slice(0, 2),
        [
          'Codex',
          replies[1] ||
            '我把小屋设为裁切焦点，给标题下方加了一层渐变。地点和拍摄日期移到了照片下面。'
        ],
        ...logs.slice(2, 5),
        ['Codex', replies[2] || '构建通过，预览已在 Mac mini 上启动。'],
        ['你', ask[1] || '再看看手机端，别让标题挡住小屋。'],
        logs[5]
      ]
    }
    if (n === -2)
      return [
        ['你', '检查首页构建，确认可以正常运行。'],
        ['Forge', data.approval || '等待确认'],
        ...(data.approval === '已允许' ? [['工具', actions[4][7]]] : [])
      ]
    const pair = snippets[names()[n]]
    return pair
      ? [
          ['你', pair[0]],
          ['Codex', pair[1]]
        ]
      : []
  }
  function chatText() {
    if (browserSession.demo()) return browserSession.task()
    if (centerBots.titleFor(session)) return centerBots.chat()
    if (session >= 10) return workspace.content()
    const [q, a] = snippets[names()[session]] || [
      curr(),
      '已保留这次讨论的上下文。可以继续补充需要处理的内容。'
    ]
    if (session === -1)
      return `<div class="fresh">${ic('MessageSquare', 28, 'mut')}<b>临时聊天</b><span>此聊天不关联项目。</span></div>`
    if (session === -2)
      return `<div class="question">检查首页构建，确认可以正常运行。</div>${remote.approval()}`
    return `<div class="question">${esc(q)}</div><div class="author fl">${nativeAvatar()}<b>Codex</b><small>10:42</small></div><p>${esc(a)}</p>`
  }
  function journal() {
    const thread = document.querySelector('#journal')
    const content = thread.content.cloneNode(true)
    const put = (slot, value) => {
      content.querySelector('[data-insert="' + slot + '"]').innerHTML = value
    }
    put('photo', btn('tab:preview', img('field', 52), 'thumb', '预览封面'))
    put(
      'byline',
      nativeAvatar() +
        '<b>Codex</b><small>10:42</small>' +
        fill +
        btn(
          'timeline',
          ic('ChartGantt', 15) +
            '执行时间线' +
            ic(details.timeline ? 'ChevronUp' : 'ChevronDown', 12),
          'tracepick ' + (details.timeline ? 'sel' : ''),
          '执行时间线'
        )
    )
    put(
      'steps',
      details.timeline
        ? flowChart()
        : `${btn('summary', ic('ListChecks', 15) + '已读取 3 个文件，分析了 1 张图片' + fill + '1.7 s' + ic(details.summary ? 'ChevronDown' : 'ChevronRight', 12), 'step compact')}${details.summary ? `<div class="grouped">${trace(0)}${trace(1)}</div>` : ''}`
    )
    put('patch', changes())
    put('build', details.timeline ? '' : trace(4))
    put('followup', nativeAvatar() + '<b>Codex</b><small>10:43</small>')
    put(
      'inspect',
      work.progress() ??
        (remote.replacedCheck()
          ? ''
          : centerBots.invites.applied() || running()
            ? trace(5)
            : `<div class="paused fl">${ic(data.halted ? 'Square' : 'Pause', 14)} ${data.halted ? '已停止' : '已暂停'}手机端检查 ${btn('stop', data.halted ? '重新检查' : '继续检查', 'blue')}</div>`)
    )
    if (details.timeline) content.querySelector('.followup').classList.add('compact-followup')
    const wrap = document.createElement('div')
    wrap.append(content)
    return wrap.innerHTML
  }
  function thread() {
    return `<div class="messages" data-scroll="msg${key()}"><div class="inner">${!host && !session ? journal() : chatText()}${centerBots.banner()}${(
      sent[key()] || []
    )
      .map(
        (t, i) =>
          centerBots.invites.message(t, i) +
          centerBots.receipt(session, i) +
          remote.feedback(host, session, i) +
          work.afterMessage(i)
      )
      .join('')}</div></div>`
  }
  function modelPopup() {
    const a = accounts[account]
    return `<div class="pop pickmodel"><div class="pickgrid"><div><div class="caption-label">账户</div>${accounts.map((ac, i) => btn('account:' + i, acctIcon(i) + '<span class="el">' + ac[0] + '</span>' + fill + (account == i ? ic('Check', 14) : ''), 'mi ' + (account == i ? 'sel' : ''))).join('')}</div><div><div class="caption-label">模型</div>${accountInfo.modelSet[account].map((n, i) => btn('model:' + i, '<span class="el">' + esc(n) + '</span>' + fill + (model == i ? ic('Check', 14) : ''), 'mi ' + (model == i ? 'sel' : ''))).join('')}</div></div>${line}<div class="fl effort"><small>推理等级</small>${fill}${levels.map((l, i) => btn('level:' + i, l, level == i ? 'sel' : '')).join('')}</div>${line}<div class="fl modelbottom">${chip(account >= 4 ? '额度未提供' : accountInfo.quota[account], a[6])}${fill}${chip(ic('Terminal', 12) + cli(account, model))}</div></div>`
  }

  function sessionTools(recipient) {
    const disabled = data.sessionTools?.[key()] || []
    const project = workspace.currentTree()?.parent
    const groups = ['skill', 'mcp']
      .map((type) => {
        const names = type === 'skill' ? centerBots.skills : centerBots.servers
        const rows = names
          .map((name, i) => {
            const allowed = recipient
              ? centerBots.linked(recipient, type).includes(i)
              : !centerBots.blocked(type, i) && centerBots.inScope(type, i, project)
            if (!allowed) return ''
            const id = type + '-' + i
            const on = !disabled.includes(id)
            const label = type === 'mcp' ? data.serverNames?.[i] || name : name
            return `<button type="button" class="mi" role="switch" aria-checked="${on}" data-act="sessionTool:${id}">${ic(type === 'skill' ? 'Layers' : 'Cable', 15)}<span class="el">${esc(label)}</span>${fill}${on ? ic('Check', 15, 'blue') : '<small>已关闭</small>'}</button>`
          })
          .join('')
        return rows
          ? '<div class="caption-label">' +
              (type === 'skill' ? '技能' : 'MCP 服务器') +
              '</div>' +
              rows
          : ''
      })
      .join('')
    return (
      '<div class="pop attach session-tools"><div class="fl"><b>本次会话</b>' +
      fill +
      btn('sessionTool:reset', '恢复默认', 'quiet') +
      '</div>' +
      (groups || '<div class="caption-label">当前没有可用工具</div>') +
      '</div>'
    )
  }

  function composer() {
    const invited = centerBots.invites.recipient(),
      [acct, modelId, effort] = invited?.model || [account, model, level],
      a = accounts[acct],
      name = esc(accountInfo.modelSet[acct][modelId]),
      permissions = ['按需审批', '只读', '自动执行'],
      recipient = invited || centerBots.assigned(session),
      stop = running() && !invited && !drafts[key()]?.trim(),
      placeholder = invited
        ? '请 ' + invited.name + ' 帮忙…'
        : recipient
          ? '给 ' + recipient.name + ' 发消息，@ 引用文件，/ 使用技能'
          : centerBots.invites.available(session)
            ? '发送消息，@ 邀请 Bot 或引用文件，/ 使用技能'
            : '发送消息，@ 引用文件，/ 使用技能',
      value = drafts[key()] || ''
    const modelLabel = `<span>${a[0]}</span><b>${name}</b><span>${levels[effort]}</span>`
    const controls = invited
      ? `<span class="fl pi-read">${ic('LockKeyhole', 14)}只读</span>${fill}<span class="fl modelpick pi-model-label" title="${esc(invited.name)} 的默认模型">${modelLabel}</span>`
      : btn(
          'pop:mode',
          ic('ShieldCheck', 14) + `<span>${permissions[permit]}</span>` + down,
          'approval blue'
        ) +
        fill +
        btn('pop:model', modelLabel + down, 'modelpick', '选择账户、模型与等级')
    return `<div class="composer-wrap"><div class="compose-inner">${work.queue()}<div class="composer">${work.references()}${centerBots.invites.address()}<textarea aria-label="消息草稿" id="draft" rows="2" placeholder="${esc(placeholder)}">${esc(value)}</textarea><div class="composeactions fl">${ib('pop:attach', 'Plus', '添加内容', 18)}${ib('pop:sessionTools', 'Layers', '会话工具', 17, data.sessionTools?.[key()]?.length ? 'sel' : '')}${centerBots.composerInfo()}${controls}${ib('voice', details.listening ? 'Pause' : 'Mic', '语音输入', 16, 'mic ' + (details.listening ? 'sel' : ''))}${btn('send', ic(stop ? 'Square' : 'ArrowUp', stop ? 11 : 17), 'send' + (invited ? ' pi-send' : ''), stop ? '暂停任务' : '发送')}</div></div>
<div class="statusbar fl">${board === 'quota-detail' && host === 1 && acct === 0 ? composerQuota(ic, acctIcon(acct), a) : btn('pop:quota', chip('额度 ' + a[5], a[6]), '', '查看消费详情')}${workspace.currentTree() ? btn('treeinfo', ic('PanelsTopLeft', 13) + '<span class="el">' + esc(workspace.currentTree().name) + '</span>' + down, 'treebtn') : ''}${fill}${chip(ic('Terminal', 12) + cli(acct, modelId), 'agent')}</div>
${
  pop === 'sessionTools'
    ? sessionTools(recipient)
    : pop == 'model'
      ? modelPopup()
      : pop == 'mode'
        ? `<div class="pop modest">${permissions.map((n, i) => btn('mode:' + i, n + fill + (i == permit ? ic('Check', 14) : ''), 'mi')).join('')}</div>`
        : pop == 'attach'
          ? `<div class="pop attach">${centerBots.invites.available(session) ? `<button type="button" class="mi" data-ba="switch">${ic('Bot', 15)}${invited ? '更换 Bot' : '邀请 Bot'}${fill}<small>@</small></button>` : ''}${btn('tab:files', ic('File', 15) + '引用文件', 'mi')}${btn('nx:search', ic('Search', 15) + '快速查找' + fill + '<small>⌘ K</small>', 'mi')}${btn('page:skills', ic('Layers', 15) + 'SKILL 集成', 'mi')}</div>`
          : pop == 'tree'
            ? workspace.popup()
            : ''
}</div></div>`
  }
  function middle() {
    return `<section class="middle"><header class="conversationbar">${!side ? ib('side', 'PanelLeft', '展开侧栏', 17) : ''}${workspace.tabs(pop === 'history') || `<b class="el">${esc(curr())}</b>`}${!right ? ib('right', 'PanelRight', '展开右栏', 17) : ''}</header>${remote.notice()}${centerBots.dmHeader()}${thread()}${composer()}</section>`
  }
  const webmark = `<svg width="27" height="18" viewBox="0 0 32 19" fill="currentColor" aria-hidden="true"><path d="M0 18 10 1l3.5 6L7 18zm10 0L20 1l11 17h-7L20 11l-4 7Z"/></svg>`
  function browser() {
    if (host && !browserSession.isDrafts())
      return `<div class="empty">${ic('Globe', 21)}<b>${hostNow()[4]}</b>尚未启动预览服务${btn('browser:drafts', ic('Globe', 14) + '打开 Field Notes 草稿箱', 'quiet')}</div>`
    const bar = browserSession.toolbar(pop, phone, details.inspect)
    if (browserSession.isDrafts())
      return `<div class="web">${bar}${browserSession.drafts(webmark, phone)}</div>`
    return `<div class="web">${bar}
${centerBots.invites.preview()}<div class="webview ${centerBots.invites.proposed() ? 'pi-proposal' : ''} ${phone ? 'narrow' : ''}" data-scroll="site"><div class="site ${details.inspect ? 'inspect' : ''}"><div class="sitebrand fl">${webmark}<b>Field Notes</b>${fill}${browserSession.ready() ? img('user', 23) : ''}${ib('sitemenu', 'Menu', '作品目录', 19)}</div>
${details.contents ? `<div class="contents">${['Iceland', 'Vík', 'South Coast'].map((t, i) => btn('slide:' + i, '0' + (i + 1) + '　' + t, 'mi')).join('')}${btn('browser:drafts', ic('LockKeyhole', 13) + '草稿箱', 'mi')}</div>` : ''}
<div class="hero scene${slide}">${img('field', 500)}<div class="herotext"><div>FIELD JOURNAL &nbsp; / &nbsp; 0${slide + 1}</div><h2>${['Iceland', 'Vík', 'South Coast'][slide]}</h2></div></div>
<div class="caption fl"><span>ICELAND &nbsp; / &nbsp; 0${slide + 1}</span>${fill}SEP 2026</div><h3>${['South Coast', 'Red House', 'Green Valley'][slide]}</h3><div class="place">Vík, Iceland · 63°25′ N &nbsp; 19°00′ W</div>
<div class="sitefoot fl">0${slide + 1} <span>/ &nbsp;03</span>${fill}${ib('prev', 'ArrowLeft', '上一张', 18)}${ib('next', 'ArrowRight', '下一张', 18)}</div></div></div></div>`
  }
  function diff() {
    const alternate = work.alternateDiff()
    if (alternate) return alternate
    /** @type {[string, number, string[]][]} */
    const sets = [
      [
        'Home.tsx',
        17,
        [
          ' <main>',
          '-  <Header title="Field Notes" />',
          '+  <section className="cover">',
          '+    <img src={journal.cover}',
          '+      alt="冰岛南岸的红屋顶小屋" />',
          '+    <h1>Iceland</h1>',
          '+  </section>',
          '   <Gallery entries={photos} />',
          ' </main>'
        ]
      ],
      [
        'home.css',
        42,
        [
          ' .cover img {',
          '   object-fit: cover;',
          '-  object-position: center;',
          '+  object-position: 71% 66%;',
          ' }',
          ' ',
          '+.cover h1 {',
          '+  position: absolute;',
          '+  bottom: 24px;',
          '+  left: 24px;',
          '+  color: #fff;',
          '+}'
        ]
      ]
    ]
    const resolution = data.turns?.['0-0']?.resolution
    if (resolution === 'both') sets[1][2][3] = '+  object-position: var(--focus, 71% 66%);'
    if (resolution === 'other') sets[1][2][3] = '+  object-position: var(--focus);'
    const added = centerBots.invites.applied() ? 3 : 0
    if (added)
      sets[1][2].push('+@media (max-width: 360px) {', '+  .cover h1 { font-size: 44px; }', '+}')
    return `<div class="diffbody" data-scroll="diff"><div class="diffintro fl">工作树变更${fill}<small>2 个文件</small><span class="green">+${42 + added}</span><span class="red">−16</span></div>${sets.map(([file, start, ls], i) => `${btn('diff:' + i, ic(details['diff' + i] ? 'ChevronRight' : 'ChevronDown', 13) + ic(i ? 'Braces' : 'FileCode2', 14, i ? 'purple' : 'blue') + file + fill + `<small class="green">+${i ? 18 + added : 24}</small><small class="red">−${i ? 5 : 11}</small>`, 'diffheader')}${details['diff' + i] ? '' : `<div class="snippet">${ls.map((s, j) => `<div class="${s[0] == '+' ? 'ins' : s[0] == '-' ? 'del' : ''}"><span>${start + j}</span>${esc(s)}</div>`).join('')}</div>`}`).join('')}</div>`
  }
  function toolBody(k) {
    if (host && ['files', 'terminal', 'diff', 'canvas'].includes(k)) {
      const pc = host === 2
      const name = pc ? 'ArchiveFilters' : 'Workspace'
      const parts = ['src', name + '.tsx', name + '.css', 'package.json']
      if (k === 'files')
        return `<div class="filesview">${workspace.folder()}${parts.map((f, i) => (i === 0 ? btn('file:0', ic(details.dir0 ? 'FolderClosed' : 'FolderOpen', 14) + f, 'mi') : details.dir0 && i < 3 ? '' : btn('attachfile:' + f, ic('File', 14) + (i < 3 ? '　' : '') + f + fill, 'mi'))).join('')}</div>`
      if (k === 'terminal')
        return `<div class="term"><div class="diffintro fl">${dot()}${pc ? 'PowerShell' : 'zsh'}${fill}<small>${hostNow()[0]} · ${hostNow()[5]}</small></div><pre>${pc ? 'PS D:/Projects/studio-index&gt;' : '~/Projects/nexus ❯'} pnpm test ${pc ? 'archive' : 'workspace'}\n\n<span class="blue"> RUN </span> ${hostNow()[4]}\n\n<span class="green"> ✓ </span> src/${name}.test.tsx (6 tests)\n\n Test Files  <span class="green">1 passed</span>\n      Tests  <span class="green">6 passed</span>\n   Duration  1.2 s\n\n<span class="caret"></span></pre></div>`
      return `<div class="empty">${ic(tabs[k][0], 21)}<b>${hostNow()[4]}</b>${k === 'diff' ? '暂无文件变更' : '空白画布'}</div>`
    }
    if (k == 'preview') return browser()
    if (k == 'diff') return diff()
    if (k == 'terminal')
      return `<div class="term"><div class="diffintro fl">${dot()} zsh ${fill}<small>${hostNow()[0]} · ${hostNow()[5]}</small></div><pre><span class="green">❯</span> pnpm build\n\n<span class="blue">vite</span> building for production…\n<span class="green">✓</span> 42 modules transformed.\n\ndist/index.html          1.48 kB\ndist/assets/home.css    10.87 kB\ndist/assets/index.js   132.44 kB\n\n<span class="green">✓ built in 2.4s</span>\n\n<span class="green">❯</span> pnpm dev\n\n  Local   <span class="blue">http://localhost:5173/</span>\n  <span class="caret"></span></pre></div>`
    if (k === 'linked') return workspace.sidePanel()
    if (k == 'files')
      return `<div class="filesview">${workspace.folder()}
${['public', '　iceland-red-house.jpg', 'src', '　pages', '　　Home.tsx', '　styles', '　　home.css', '　data', '　　journal.ts', 'package.json'].map((f, i) => ((i === 1 && details.dir0) || (i >= 3 && i <= 8 && details.dir2) || (i === 4 && details.dir3) || (i === 6 && details.dir5) || (i === 8 && details.dir7) ? '' : btn(i == 1 ? 'tab:preview' : i == 4 || i == 6 ? 'tab:diff' : f.includes('.') ? 'attachfile:' + f.trim() : 'file:' + i, ic(f.includes('.') ? 'File' : details['dir' + i] ? 'FolderClosed' : 'FolderOpen', 14) + f + fill + ([4, 6].includes(i) ? '<small class="orange">M</small>' : ''), 'mi'))).join('')}</div>`
    if (k == 'canvas') return `<div class="canvasview">${inlineShot()}</div>`
    if (k == 'chat')
      return `<div class="empty">${ic('MessageCircle', 21)}<b>临时聊天</b><input aria-label="临时聊天" placeholder="开始一段独立对话" value="${esc(extra)}" id="extra"></div>`
    return `<div class="empty"><div class="addtools">${btn('pop:tools', ic('Plus', 17) + '添加页面' + down, 'quiet')}<div class="fl">${['terminal', 'files', 'preview', 'chat'].map((k) => ib('tab:' + k, tabs[k][0], tabs[k][1])).join('')}</div></div></div>`
  }
  function panel() {
    const all = { ...tabs, linked: ['MessageSquare', esc(workspace.splitName())] }
    const tab = (k) =>
      `<div class="tab ${tool == k ? 'picked' : ''}">${btn('tab:' + k, ic(all[k][0], 14) + all[k][1], 'tabbtn')}${ib('close:' + k, 'X', '关闭' + all[k][1], 12)}</div>`
    return `<section class="panel "><header class="tabstrip fl"><div class="tabflow fl" data-scroll="tabs">${tools.map(tab).join('')}</div>${ib('pop:tools', 'Plus', '添加页面', 16)}${fill}${ib('wide', wide ? 'Minimize' : 'Maximize', wide ? '退出全屏' : '全屏显示右栏', 15)}${ib('right', 'PanelRight', '收起右栏', 17)}</header>${pop == 'tools' ? `<div class="pop toolpop">${['terminal', 'files', 'preview', 'chat', 'diff'].map((k) => btn('tab:' + k, ic(tabs[k][0], 15) + tabs[k][1] + fill + (tools.includes(k) ? ic('Check', 13) : ''), 'mi')).join('')}</div>` : ''}${toolBody(tool)}</section>`
  }

  function screenshotPreset() {
    const panels = {
      terminal: 'terminal',
      files: 'files',
      'web-preview': 'preview',
      canvas: 'canvas',
      'side-chat': 'chat',
      'side-chat-new': 'chat',
      'file-diff': 'diff',
      'tool-fullscreen': 'preview',
      'split-view': 'preview'
    }
    const picks = {
      'model-picker': 0,
      'claude-picker': 1,
      'gemini-picker': 2,
      'relay-picker': 3,
      'model-applied': 1
    }
    const menus = {
      'workspace-menu': 'user',
      quota: 'quota',
      'codex-resets': 'quota',
      'host-switch': 'host',
      'tabs-add': 'tools',
      'tools-add': 'tools'
    }
    if (Object.hasOwn(picks, board)) {
      account = data.origin && data.pick ? data.pick[0] : picks[board]
      model = data.pick?.[0] === account ? data.pick[1] : 0
      level = data.pick?.[0] === account ? data.pick[2] : account === 0 ? 2 : 1
      if (board !== 'model-applied') pop = 'model'
    }
    if (board === 'window-controls') main.classList.add('show-controls')
    if (['focus', 'split-view'].includes(board)) side = false
    if (board === 'focus') right = false
    if (board === 'chat' || board === 'quota-detail') {
      if (board === 'quota-detail') chooseHost(1)
      session = 2
      right = false
    }
    if (board === 'chat-new') {
      session = -1
      right = false
    }
    if (remote.duet && !remote.manager) right = false
    if (board === 'approve-task' || board === 'mobile-approval') {
      chooseHost(0)
      session = -2
      right = false
      account = 1
      level = 1
    }
    if (['merged-session', 'new-session', 'mobile-actions'].includes(board)) right = false
    if (board.startsWith('browser-')) {
      chooseHost(1)
      session = 0
      workspace.active().name = '检查摄影集草稿'
      tabTo('preview')
      if (board === 'browser-import' || board === 'browser-expired') pop = 'browser'
    }
    if (board === 'local-mac' || board === 'attention') chooseHost(1)
    if (board === 'remote-studio') chooseHost(2)
    if (board === 'execution-trace') details.timeline = true
    if (board === 'execution-log') {
      details.summary = true
      details[4] = true
    }
    if (['tools-empty', 'tools-add'].includes(board)) {
      tool = 'start'
      tools = ['start']
    }
    if (panels[board]) {
      tool = panels[board]
      tools = ['terminal', 'files', 'preview']
      if (!tools.includes(tool)) tools.push(tool)
    }
    if (board === 'side-chat') extra = '这张照片还能怎样裁切？'
    if (board === 'tool-fullscreen') wide = true
    if (menus[board]) pop = menus[board]
    if (board === 'context-low' && !data.desk)
      drafts[key()] = '继续核对小屏效果，保留小屋和标题的位置。'
  }
  function snapshot() {
    return {
      side,
      right,
      tool,
      tools,
      details,
      drafts,
      host,
      session,
      account,
      model,
      level,
      permit,
      stopped,
      phone,
      fold,
      extra,
      slide,
      sent,
      scrollMemo,
      st
    }
  }
  function remember() {
    main
      .querySelectorAll('[data-scroll]')
      .forEach((el) => (scrollMemo[el.dataset.scroll] = [el.scrollLeft, el.scrollTop]))
  }
  function save() {
    remember()
    data.desk = snapshot()
    stateInput.value = JSON.stringify(data)
  }
  function restore() {
    remote.syncDevices()
    const d = data.desk
    ;[account, model, level] = defaultModel()
    if (d) {
      ;({
        side,
        right,
        tool,
        tools,
        details,
        drafts,
        host,
        session,
        account,
        model,
        level,
        permit,
        stopped,
        phone,
        fold,
        extra,
        slide,
        sent,
        scrollMemo,
        st
      } = d)
    }
    syncAccounts()
    if (!secondary) {
      if (!d || board !== 'workbench') screenshotPreset()
      workspace.preset()
      workspace.active()
      centerBots.preset()
      remote.preset()
      work.preset()
      if (inComposer && data.origin) modelOpen = d ? [d.account, d.model, d.level] : defaultModel()
      if (data.destination != null) {
        chooseHost(data.destination)
        delete data.destination
      }
      if (board === 'workbench' && data.resume) {
        session = data.resume.session
        centerBots.select(session)
        if (data.resume.account) {
          ;[account, model, level] = data.resume.account
        }
        delete data.resume
      }
      if (board === 'workbench' && data.tryAccount != null) {
        modelOpen = [account, model, level]
        account = data.tryAccount
        ;[model, level] = data.accounts.prefs[account]
        pop = 'model'
        wide = false
        delete data.tryAccount
      }
    }
  }
  function menuMount() {
    const dock = $('#desk-dock')
    if (!dock) return
    const portal = $('.menu-space')
    if (!portal) {
      dock.hidden = true
      return
    }
    portal.append(dock)
    dock.hidden = false
    const info = {
      accounts: accounts.length + ' 个',
      usage: smallSpark(0, 54, 15),
      devices: remote.paused() ? '离线' : `${dot()} ${hostNow()[2]}`,
      mcp: `${total('mcp', 4)} / 4`,
      skills: `${total('skills', 5)} / 5`
    }
    for (const item of dock.querySelectorAll('button')) {
      const k = item.dataset.remote
      item.classList.toggle('sel', k === page)
      item.querySelector('small').innerHTML = k === page ? ic('Check', 14) : info[k]
    }
  }
  function render() {
    remember()
    const dock = $('#desk-dock')
    if (dock) {
      dock.hidden = true
      $('#desk-links').append(dock)
    }
    main.classList.toggle('light', data.theme === 'light')
    main.classList.toggle('wide', wide)
    main.classList.toggle('noleft', !side)
    workspace.rememberTab()
    if (board === 'account-dialog') renderAccountRows(accountInfo, accounts, defaultModel()[0])
    const nav = side && !wide ? rail() : ''
    if (secondary) {
      main.innerHTML = nav
      root.classList.toggle('collapsed', !side)
      $('#desk-current').textContent = curr()
      $('#desk-restore').hidden = side
    } else {
      main.innerHTML =
        headControls() +
        nav +
        (centerBots.manager
          ? centerBots.center()
          : remote.manager
            ? remote.center()
            : (!wide ? middle() : '') + (right ? panel() : ''))
    }
    main.insertAdjacentHTML('beforeend', centerBots.popup() + remote.display())
    menuMount()
    const filter = main.querySelector('.spend-filter select')
    if (filter) filter.onchange = () => act('spend-account:' + filter.value)
    main.querySelectorAll('[data-scroll]').forEach((el) => {
      const pos = scrollMemo[el.dataset.scroll]
      if (pos) {
        el.scrollLeft = pos[0]
        el.scrollTop = pos[1]
      }
    })
    const bar = $('.tabflow'),
      tab = $('.picked')
    if (bar && tab) {
      if (tab.offsetLeft + tab.offsetWidth > bar.offsetLeft + bar.clientWidth)
        bar.scrollLeft += tab.offsetLeft + tab.offsetWidth - bar.offsetLeft - bar.clientWidth
      if (tab.offsetLeft < bar.offsetLeft) bar.scrollLeft += tab.offsetLeft - bar.offsetLeft
    }
    workspace.after()
    centerBots.after()
    remote.after()
    work.after()
    save()
  }
  function tabTo(k) {
    if (!tools.includes(k)) {
      tools = tools.filter((x) => x !== 'start')
      tools.push(k)
    }
    tool = k
    right = true
    pop = ''
  }
  function toast(message) {
    if (secondary) {
      ui.notify(message)
      return
    }
    clearTimeout(toastTimer)
    const element = $('#toast')
    element.textContent = message
    element.hidden = false
    toastTimer = setTimeout(() => (element.hidden = true), 2450)
  }
  function chooseHost(i) {
    remote.onSwitch()
    if (host === i) return
    centerBots.clear()
    st[host] = {
      session,
      right,
      tools,
      tool,
      account,
      model,
      level,
      details,
      fold,
      phone,
      slide,
      extra,
      permit
    }
    host = i
    const h = st[i] || {
      session: 0,
      right: i === 2 && !remote.duet,
      tool: i === 2 ? 'terminal' : 'start',
      tools: i === 2 ? ['files', 'terminal'] : ['start'],
      account: defaultModel()[0],
      model: defaultModel()[1],
      level: defaultModel()[2],
      details: {},
      fold: {},
      phone: false,
      slide: 0,
      extra: '',
      permit: 0
    }
    ;({
      session,
      right,
      tools,
      tool,
      account,
      model,
      level,
      details,
      fold,
      phone,
      slide,
      extra,
      permit
    } = h)
    wide = false
    pop = ''
  }
  function go(to) {
    if (to === board) {
      pop = ''
      render()
      return
    }
    const link = $('[data-remote="' + to + '"]')
    if (link) {
      save()
      link.click()
    }
  }
  function jumpSession(i) {
    session = i
    centerBots.select(i)
    if (secondary || centerBots.manager || remote.manager) return go('workbench')
  }
  function dismissModel() {
    if (pop === 'model' && modelOpen) {
      ;[account, model, level] = modelOpen
      modelOpen = null
    }
  }
  function act(id) {
    const [a, b, c] = id.split(':'),
      n = Number(b),
      was = pop
    let msg = '',
      end = false,
      focus = ''
    if (!['account', 'model', 'level'].includes(a)) dismissModel()
    pop = ''
    switch (a) {
      case 'reset-view':
        monitor = b === 'back' ? null : resetReplay()
        pop = 'quota'
        break
      case 'reset-day':
      case 'reset-sync':
      case 'reset-tab':
        if (a === 'reset-day') monitor.day = n
        if (a === 'reset-sync') monitor.synced = true
        if (a === 'reset-tab') monitor.feed = b === 'feed'
        pop = 'quota'
        break
      case 'spend-account':
      case 'spend-period':
      case 'spend-bucket':
        if (a === 'spend-account') spendAccount = n
        if (a === 'spend-period') spendPeriod = n
        spendBucket = a === 'spend-bucket' && n !== spendBucket ? n : -1
        pop = 'quota'
        focus = a === 'spend-account' ? '.spend-filter select' : '[data-act="' + id + '"]'
        break
      case 'sessionTool': {
        const overrides = (data.sessionTools ??= {})
        const disabled = new Set(overrides[key()])
        if (b === 'reset') disabled.clear()
        else if (!disabled.delete(b)) disabled.add(b)
        overrides[key()] = [...disabled]
        pop = 'sessionTools'
        break
      }
      case 'nx':
        return work.act(b, c)
      case 'side':
        side = !side
        break
      case 'pop':
        if (b === 'quota') monitor = null
        pop = b == was ? '' : b
        if (pop === 'model') modelOpen = [account, model, level]
        if (['host', 'quota', 'user'].includes(pop)) side = true
        break
      case 'page':
        if (c != null) {
          data.account = +c
          return go('account-detail')
        }
        return go(b)
      case 'host':
        chooseHost(n)
        if (secondary || centerBots.manager || remote.manager) return go('workbench')
        break
      case 'fold':
        fold[b] = !fold[b]
        break

      case 'session':
        jumpSession(n)
        if (secondary || centerBots.manager || remote.manager) return
        break
      case 'new':
        if (b === 'chats') {
          right = false
          jumpSession(-1)
          if (secondary || centerBots.manager || remote.manager) return
          focus = '#draft'
        } else return centerBots.create()
        break
      case 'open':
        return go(b)
      case 'timeline':
        details.timeline = !details.timeline
        break
      case 'log':
        details[n] = !details[n]
        break
      case 'logs':
        details.files = !details.files
        break
      case 'summary':
        details.summary = !details.summary
        break
      case 'tab':
        if (b === 'files') workspace.resetFolder()
        tabTo(b)
        break
      case 'close':
        tools = tools.filter((x) => x != b)
        if (tool == b) tabTo(tools.at(-1) || 'start')
        break
      case 'wide':
        wide = !wide
        break
      case 'right':
        wide = false
        right = !right
        break
      case 'treeinfo':
        pop = was == 'tree' ? '' : 'tree'
        break
      case 'diff':
        details['diff' + b] = !details['diff' + b]
        break
      case 'phone':
        phone = !phone
        break
      case 'browser':
        if (remote.paused() && ['import', 'retry'].includes(b))
          return toast('执行设备离线，恢复连接后可继续')
        if (b === 'drafts') details.contents = false
        pop = browserSession.action(b, Number(c))
        break
      case 'reload':
        msg = '预览已刷新'
        break
      case 'inspect':
        details.inspect = !details.inspect
        break
      case 'prev':
      case 'next':
      case 'slide':
        slide = a == 'slide' ? n : (3 + slide + (a == 'prev' ? -1 : 1)) % 3
        details.contents = false
        break
      case 'sitemenu':
        details.contents = !details.contents
        break
      case 'file':
        details['dir' + n] = !details['dir' + n]
        break
      case 'account':
        account = n
        ;[model, level] = data.accounts?.prefs?.[n] || accountInfo.seedState().prefs[n]
        pop = 'model'
        break
      case 'cancelmodel':
        if (inComposer && data.origin) {
          const returnTarget = data.origin === 30 ? 'executors' : 'accounts'
          delete data.origin
          delete data.pick
          return go(returnTarget)
        }
        break
      case 'model':
      case 'level':
        if (a === 'model') model = n
        else level = n
        if (inComposer && [26, 30, 59, 61, 62].includes(data.origin)) {
          const config = (data.accounts ??= {})
          config.base = [account, model, level]
          config.prefs ??= accountInfo.seedState().prefs
          config.prefs[account] = [model, level]
          const to = data.origin === 30 ? 'executors' : 'accounts'
          if (modelOpen) [account, model, level] = modelOpen
          modelOpen = null
          delete data.origin
          delete data.pick
          return go(to)
        }
        modelOpen = null
        centerBots.rememberModel()
        break
      case 'mode':
        permit = n
        centerBots.rememberModel()
        break
      case 'send':
        if (remote.paused()) return toast('连接恢复后可发送，草稿已保留')
        if (work.beforeSend()) return
        if (remote.live(host, session) && drafts[key()]?.trim())
          return toast('请等待当前任务完成，或先停止任务')
        if (drafts[key()]?.trim()) {
          const recipient = centerBots.invites.recipient() || centerBots.assigned(session)
          if (recipient?.disabled || recipient?.fault || recipient?.removed)
            return toast('该 Bot 当前不可用，请先重新启用或恢复连接')
          work.applyReferences()
          const job = centerBots.onSend(session, drafts[key()])
          workspace.onSend(session, drafts[key()])
          ;(sent[key()] ||= []).push(drafts[key()].trim())
          drafts[key()] = ''
          end = true
          if (!job && !centerBots.receipt(session, sent[key()].length - 1)) {
            if (!recipient && session >= 0 && (remote.duet || host !== 1 || workspace.active()))
              remote.begin(host, session, sent[key()].length - 1)
            else msg = '演示消息已添加到当前会话'
          }
          focus = '#draft'
        } else if (running() && !centerBots.invites.recipient()) stopTask(session)
        else {
          $('#draft')?.focus()
          return
        }
        break
      case 'stop':
        data.halted = false
        stopped = !stopped
        break
      case 'attachfile':
        return work.attach(b)
      case 'voice':
        details.listening = !details.listening
        msg = details.listening ? '语音输入演示 · 再点一次结束' : '已结束语音输入'
        break
    }
    render()
    if (focus) $(focus)?.focus()
    if (end) {
      const el = $('.messages')
      el.scrollTop = el.scrollHeight
      const feed = main.querySelector('.rx-feed')
      if (feed && !main.querySelector('.rx-continue')) feed.scrollTop = feed.scrollHeight
    }
    if (msg) toast(msg)
  }
  function bind() {
    root.addEventListener('click', (e) => {
      const to = e.target.closest('[data-remote]')
      if (to) {
        const id = to.dataset.remote
        if (id === 'usage' && !byBot) delete data.stats
        if (id === 'accounts') delete data.reauth
        if (id === 'workbench' && secondary && board === 'executors') delete data.origin
        if (!secondary) data.home = 1
        save()
        return
      }
      const elem = e.target.closest('[data-act]')
      if (elem) {
        act(elem.dataset.act)
        return
      }
      if (pop && !e.target.closest('.pop')) {
        dismissModel()
        pop = ''
        if (e.target.closest('textarea,input')) {
          const dock = $('#desk-dock')
          if (dock) {
            dock.hidden = true
            $('#desk-links').append(dock)
          }
          main.querySelectorAll('.pop').forEach((n) => n.remove())
          main
            .querySelectorAll('.userbtn,.quota-shortcut,.hostbtn')
            .forEach((n) => n.classList.remove('sel'))
          $('.userbtn use')?.setAttribute('href', '#icChevronDown')
          save()
        } else render()
      }
    })
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (pop === 'model' && inComposer && data.origin) {
          act('cancelmodel')
          return
        }
        if (pop) {
          dismissModel()
          pop = ''
          render()
        } else if (wide) {
          wide = false
          render()
        } else if (
          secondary &&
          !e.target.closest('input,.floating') &&
          !$('.floating') &&
          board !== 'account-menu'
        )
          go('workbench')
      }
      if (
        e.target.id === 'draft' &&
        e.key === 'Enter' &&
        !e.shiftKey &&
        !e.isComposing &&
        e.target.value.trim()
      ) {
        e.preventDefault()
        act('send')
      }
    })
    main.addEventListener('input', (e) => {
      if (e.target.id === 'extra') extra = e.target.value
      if (e.target.id === 'draft') {
        const value = e.target.value
        drafts[key()] = value
        if ($('#ws-reply') && data.projectTrees[host].split === 's' + session)
          $('#ws-reply').value = value
        const stop = running() && !centerBots.invites.recipient() && !value.trim(),
          send = $('.send')
        send.innerHTML = stop ? ic('Square', 11) : ic('ArrowUp', 17)
        send.title = stop ? '暂停任务' : '发送'
        send.setAttribute('aria-label', send.title)
        work.updateSend()
      }
      save()
    })
  }
  const browserSession = createBrowserSession({
    data,
    ic,
    img,
    btn,
    ib,
    fill,
    line,
    esc,
    nativeAvatar,
    board,
    toast,
    get key() {
      return key()
    },
    get host() {
      return host
    },
    get device() {
      return hostNow()[0]
    },
    open: () => tabTo('preview')
  })
  const remote = createRemoteControl({
    backToLocal() {
      chooseHost(1)
      pop = 'host'
    },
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
    data,
    actions,
    snippets,
    names,
    curr,
    go,
    get host() {
      return host
    },
    get session() {
      return session
    },
    get stopped() {
      return stopped
    },
    view: () => ({ host, session, stopped }),
    saved: (i) => st[i],
    avatar: (b, size) => centerBots.avatar(b, size),
    setDraft(text) {
      drafts[key()] = text
    },
    completed: (job) => work.completed(job),
    stopCheck() {
      stopped = true
      data.halted = true
    },
    messages: (i, n) => sent[i + '-' + n] || [],
    appendMessage: (i, n, text) => (sent[i + '-' + n] ??= []).push(text) - 1,
    jump(i, n) {
      dismissModel()
      pop = ''
      wide = false
      chooseHost(i)
      if (n < 0) right = false
      jumpSession(n)
      if (!secondary && !centerBots.manager && !remote.manager) render()
    }
  })
  let returnToDesk = false
  const workspace = createProjectTree({
    main,
    root,
    board,
    esc,
    ic,
    fill,
    line,
    img,
    render,
    toast,
    names,
    data,
    seedMessages,
    notes(id) {
      if (secondary || centerBots.manager || remote.manager) {
        data.pendingNotes = id
        return go('workbench')
      }
      work.act('memory', id)
    },
    get host() {
      return host
    },
    get hostInfo() {
      return hostNow()
    },
    get selected() {
      return session
    },
    nativeAvatar,
    handoff() {
      if (secondary || centerBots.manager || remote.manager) data.pendingHandoff = true
      else centerBots.startHandoff()
    },
    running: (n) => n != null && running(n),
    persona: (n) => centerBots.persona(n),
    stop: stopTask,
    clear() {
      dismissModel()
      pop = ''
    },
    expand() {
      fold.projects = false
    },
    panel(k) {
      tabTo(k)
      returnToDesk = secondary || centerBots.manager || remote.manager
      main.classList.remove('show-content')
      main.classList.add('show-panel')
    },
    closePanel(k) {
      tools = tools.filter((t) => t !== k)
      if (tool === k) tabTo(tools.at(-1) || 'start')
    },
    select(n) {
      session = n
      centerBots.select(n)
      if (!wide) {
        main.classList.remove('show-panel')
        main.classList.add('show-content')
      }
      returnToDesk = secondary || centerBots.manager || remote.manager
    },
    leave() {
      if (!returnToDesk) return false
      returnToDesk = false
      go('workbench')
      return true
    },
    draft: (n) => drafts[host + '-' + n] || '',
    setDraft(n, value) {
      drafts[host + '-' + n] = value
    },
    sent: (n) =>
      (sent[host + '-' + n] || []).flatMap((text, index) => [
        ...centerBots.invites.rows(n, index, text),
        ...remote.records(host, n, index)
      ]),
    send(n, text) {
      if (remote.paused()) return toast('连接恢复后可发送')
      const recipient = centerBots.invites.recipient(n) || centerBots.assigned(n)
      if (recipient?.disabled || recipient?.fault || recipient?.removed)
        return toast('请先切换到可用的 Bot')
      centerBots.onSend(n, text)
      workspace.onSend(n, text)
      ;(sent[host + '-' + n] ??= []).push(text)
      drafts[host + '-' + n] = ''
    }
  })
  let byBot = false
  const centerBots = createBotCenter({
    main,
    root,
    board,
    data,
    info: accountInfo,
    ic,
    esc,
    img,
    fill,
    render,
    save,
    toast,
    names,
    curr,
    acctIcon,
    cli,
    seedMessages,
    defaultModel,
    go,
    get host() {
      return host
    },
    get session() {
      return session
    },
    get hostInfo() {
      return hostNow()
    },
    get stopped() {
      return stopped
    },
    stop() {
      stopped = true
      data.halted = true
    },
    clear() {
      dismissModel()
      pop = ''
    },
    config: () => [account, model, level, permit],
    apply(values) {
      ;[account, model, level, permit] = values
    },
    sent: (n) => sent[host + '-' + n] || [],
    draft: () => drafts[key()] || '',
    setDraft(text) {
      drafts[key()] = text
    },
    append(text) {
      return (sent[key()] ??= []).push(text) - 1
    },
    preview(tab) {
      if (tab === 'preview') slide = 0
      if (board === 'mobile-actions') main.classList.remove('show-content')
      if (tab === 'diff') {
        details.diff0 = true
        details.diff1 = false
      }
      tabTo(tab)
      main.classList.add('show-panel')
    },
    open(n) {
      session = n
      centerBots.select(n)
      wide = false
      if (n < 0) right = false
      main.classList.remove('show-panel')
      main.classList.add('show-content')
      if (secondary || centerBots.manager || remote.manager) go('workbench')
    },
    suggest(text) {
      const previous = drafts[key()] || ''
      drafts[key()] = previous ? previous + '\n' + text : text
    },
    get panelOpen() {
      return right
    },
    backToSource(n, hadPanel) {
      workspace.choose('s' + n)
      if (hadPanel) right = true
    },
    usage(id) {
      data.stats = { period: 0, filter: [3, id], sort: 0, page: 0, descending: true }
      byBot = true
      go('usage')
      byBot = false
    }
  })
  const work = createWorkbenchActions({
    main,
    root,
    board,
    secondary,
    data,
    ic,
    img,
    fill,
    btn,
    ib,
    esc,
    line,
    toast,
    render,
    workspace,
    centerBots,
    remote,
    names,
    hosts,
    accounts,
    acctIcon,
    accountInfo,
    running,
    seedMessages,
    get key() {
      return key()
    },
    get host() {
      return host
    },
    get session() {
      return session
    },
    get account() {
      return account
    },
    get draft() {
      return drafts[key()] || ''
    },
    set draft(v) {
      drafts[key()] = v
    },
    get stopped() {
      return stopped
    },
    set stopped(v) {
      stopped = v
    },
    messages: (k = key()) => (sent[k] ??= []),
    get panel() {
      return right && tool
    },
    open(k) {
      wide = false
      tabTo(k)
    },
    pop(v) {
      dismissModel()
      pop = v
    },
    jump(n) {
      wide = false
      jumpSession(n)
    },
    change(i) {
      account = i
      model = 0
      centerBots.rememberModel()
    }
  })
  bind()
  if (secondary) {
    ui.scopeTargets = () => [
      { label: '全局', name: '全局' },
      ...workspace
        .available()
        .filter((item) => item.id.startsWith('p'))
        .map(({ id, name }) => ({ id, name, label: '项目 · ' + name })),
      ...centerBots.list().map(({ id, name }) => ({ id, name, label: '机器人 · ' + name }))
    ]
    ui.hooks.push(() => {
      restore()
      render()
    })
    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-cmd=theme]'))
        main.classList.toggle('light', data.theme === 'light')
      const b = e.target.closest('[data-go]')
      if (!b) return
      const t = Number(b.dataset.go)
      if (t === 6 || t === 7) data.destination = t === 6 ? 1 : 2
      save()
    })
  } else {
    function restoreField(value) {
      if (value) {
        try {
          Object.assign(data, JSON.parse(value))
        } catch {
          return
        }
      }
      restore()
      render()
    }
    const out = $('output[data-bind]')
    new MutationObserver(() => restoreField(out.value)).observe(out, {
      childList: true,
      subtree: true,
      characterData: true
    })
    stateInput.addEventListener('input', () => restoreField(stateInput.value))
    document.addEventListener('DOMContentLoaded', () => restoreField(out.value || stateInput.value))
  }
})()

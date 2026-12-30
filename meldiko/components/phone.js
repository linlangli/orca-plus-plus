;(() => {
  const $ = (selector) => document.querySelector(selector)
  const all = (selector) => [...document.querySelectorAll(selector)]
  const pickerDemo = $('main').dataset.page === 'phone-models'
  const page = pickerDemo ? 'compose' : $('main').dataset.page.slice(6)
  const form = $('.screen')
  const field = form.elements.phone
  const sheet = $('#sheet')
  const draft = $('textarea')
  const button = (id) => $('[data-do="' + id + '"]')
  const go = (id) => $('[data-action="go-' + id + '"]').click()
  const initial = $('output[data-bind]')
  const state = {}
  const services = {
    db: ['Supabase', '已连接 · Mac mini', '可查看项目与表结构。数据库写入权限由执行电脑管理。'],
    web: [
      'Playwright',
      '已停用 · Mac mini',
      '浏览器自动化工具当前不可用。请在电脑端检查 MCP 设置。'
    ],
    commit: [
      'git-commit',
      '全局 · Mac mini',
      '检查本地改动，按功能分批提交，并生成简短的中文提交信息。'
    ],
    review: [
      'design-review',
      'Field Notes · Mac mini',
      '检查排版、触控区域和小屏适配。仅在这个项目中可用。'
    ],
    mini: [
      'Mac mini',
      '已连接 · macOS',
      'Tailscale 直连 · 18 ms',
      '上次同步 10:48 · 已授权会话和命令审批。'
    ],
    local: [
      '这台手机',
      'iPhone · 2 台已配对电脑',
      '在对应电脑的「远程访问」中可单独解除这台手机的授权。'
    ],
    install: [
      '添加到主屏幕',
      '在 Safari 中点分享，选择「添加到主屏幕」。在 Chrome 中点菜单，选择安装应用或添加到主屏幕。',
      '如果新窗口未继承配对，请在该窗口中使用新的配对链接。'
    ],
    help: [
      '无法连接电脑',
      '确认两端已接入同一个 Tailscale 私网，电脑已唤醒，且 Nexus 允许远程访问。',
      '如果已解除授权，请向电脑申请新链接。'
    ],
    diff: [
      '本次改动',
      '封面样式与裁切位置',
      'src/cover.css   +31  −12',
      'src/gallery.ts   +11  −4'
    ],
    more: [
      '会话详情',
      'Mac mini · Tailscale 直连',
      '消息沿用电脑端会话权限。文件写入审批需在电脑上处理。'
    ]
  }
  let timer
  function notify(text) {
    const el = $('#notice')
    clearTimeout(timer)
    el.textContent = text
    el.hidden = false
    timer = setTimeout(() => {
      el.hidden = true
    }, 2300)
  }
  function element(tag, text, cl = '') {
    const el = document.createElement(tag)
    el.textContent = text
    el.className = cl
    return el
  }
  function panel(title, children) {
    $('dialog h2').textContent = title
    $('#options').replaceChildren(...children)
    if (!sheet.open) sheet.showModal()
  }
  function choices(title, labels, current, choose) {
    panel(
      title,
      labels.map((label, i) => {
        const option = element('button', label, 'option')
        option.type = 'button'
        if (label === current) {
          const mark = element('span', '✓', 'mint')
          option.setAttribute('aria-pressed', 'true')
          option.append(mark)
        }
        option.onclick = () => {
          sheet.close()
          choose(label, i)
        }
        return option
      })
    )
  }
  function info(key) {
    const [title, ...lines] = services[key]
    panel(
      title,
      lines.map((line) => element('p', line))
    )
  }
  const routing = window.phoneRouting?.({ $, element, panel, sheet, save, notify, page, state })
  if (page === 'integrations') routing.integrate()
  let demoOpened = false
  let touch
  sheet.addEventListener(
    'touchstart',
    (e) => {
      touch = sheet.scrollTop === 0 ? e.touches[0].clientY : null
    },
    { passive: true }
  )
  sheet.addEventListener('touchend', (e) => {
    if (touch != null && e.changedTouches[0].clientY - touch > 80) sheet.close()
  })
  sheet.onclick = (e) => {
    if (e.clientY < sheet.getBoundingClientRect().top) sheet.close()
  }
  form.onsubmit = (e) => e.preventDefault()
  const tab = $('nav .' + (page === 'projects' ? 'home' : page))
  for (const segment of all('.switcher button')) {
    segment.setAttribute(
      'aria-pressed',
      String(segment.dataset.action === (page === 'projects' ? 'go-projects' : 'go-recent'))
    )
  }
  if (tab) tab.setAttribute('aria-current', 'page')
  const search = $('input[type=search]')
  const groups = all('.project, .workspace')
  const expanded = () => groups.map((group) => group.open)
  function setExpanded(flags) {
    if (flags)
      groups.forEach((group, i) => {
        group.open = flags[i]
      })
  }
  let beforeSearch
  if (search) {
    search.oninput = () => {
      const rows = all('.thread,.request,.project,.bot-entry')
      const query = search.value.trim().toLowerCase()
      if (query && groups.length) beforeSearch ??= expanded()
      for (const row of rows) {
        row.hidden = !row.textContent.toLowerCase().includes(query)
        if (query && row.matches('.project') && !row.hidden) {
          row.open = true
          for (const workspace of row.querySelectorAll('.workspace')) {
            if (workspace.textContent.toLowerCase().includes(query)) workspace.open = true
          }
        }
      }
      if (!query) {
        setExpanded(beforeSearch)
        beforeSearch = undefined
      }
      for (const group of all('.list section'))
        group.hidden = !group.querySelector('.thread:not([hidden]),.bot-entry:not([hidden])')
      $('.empty').hidden = rows.some((row) => !row.hidden)
    }
  }
  function save() {
    field.value = JSON.stringify(state)
  }
  const pristine = draft ? $('.scroll').cloneNode(true) : null
  function restore() {
    const value = initial.value || field.value
    if (value) {
      try {
        Object.assign(state, JSON.parse(value))
      } catch {
        return
      }
    }
    if (state.offline?.resumed && page === 'devices') {
      const laptop = $('[data-action="go-offline"]')
      laptop.querySelector('small').textContent = 'Tailscale · 已同步'
      laptop.querySelector('.status').textContent = '已连接'
    }
    const firstMessage = state.compose?.messages?.[0] ?? state.compose?.firstMessage
    if (page === 'home' && firstMessage && !$('.recent-new')) {
      const recent = $('.thread').cloneNode(true)
      recent.classList.add('recent-new')
      delete recent.dataset.session
      delete recent.dataset.action
      delete recent.dataset.pass
      recent.dataset.do = 'resume'
      recent.querySelector('strong').textContent = firstMessage
      recent.querySelector('small').textContent = state.compose.context || 'Field Notes · 主工作区'
      recent.querySelector('.when').textContent = '刚刚'
      $('.thread').before(recent)
    }
    const view = state[page + 'View']
    if (view && search) {
      search.value = view.query || ''
      beforeSearch = view.beforeSearch
      search.oninput()
      setExpanded(view.expanded)
      $('.scroll').scrollTop = view.top
    }
    if (pristine) $('.scroll').replaceWith(pristine.cloneNode(true))
    if (state.decision) {
      for (const status of all('.status.amber')) {
        status.textContent = state.decision
        status.className = 'status'
      }
      if (page === 'approval') showResult()
    }
    if (page === 'chat' && state.thread) renderThread()
    if (page === 'bots') {
      for (const entry of all('.bot-entry')) {
        const message = state['chat' + entry.dataset.session]?.messages?.at(-1)
        if (message) entry.querySelector('.latest').lastChild.textContent = message
      }
    }
    if (['chat', 'compose', 'offline'].includes(page)) setupChat()
  }
  function showResult() {
    const ok = state.decision === '已允许'
    $('.approval-title h1').textContent = ok ? '已允许本次构建' : '已拒绝本次构建'
    $('.approval-title p').textContent = ok
      ? 'Mac mini 已收到审批结果。'
      : 'Mac mini 不会执行这条命令。'
    $('.detail .foot').hidden = true
    $('.decision').replaceChildren(element('button', '完成', 'primary'))
    $('.decision button').type = 'button'
    $('.decision button').onclick = () => $('.return').click()
  }
  function decide(allow) {
    if (state.decision) return
    state.decision = allow ? '已允许' : '已拒绝'
    showResult()
    save()
    $('.detail').scrollTop = 0
  }
  document.addEventListener(
    'click',
    (e) => {
      const dest = e.target.closest('[data-action]')
      if (!dest) return
      if (dest.matches('[aria-current],[aria-pressed="true"]')) {
        e.preventDefault()
        $('.scroll').scrollTop = 0
        return
      }
      if (
        dest.matches('.return') &&
        ['projects', 'bots'].includes(state.source) &&
        $('[data-action="go-' + state.source + '"]')
      ) {
        e.preventDefault()
        e.stopImmediatePropagation()
        go(state.source)
        return
      }
      if (['home', 'projects', 'bots'].includes(page)) {
        state.source = page
        state[page + 'View'] = {
          top: $('.scroll').scrollTop,
          query: search?.value,
          expanded: expanded(),
          beforeSearch
        }
      }
      if (
        dest.dataset.action === 'go-compose' &&
        !dest.hasAttribute('data-reopen') &&
        (state.compose?.messages?.length || state.compose?.firstMessage)
      )
        delete state.compose
      if (dest.dataset.session != null) state.thread = Number(dest.dataset.session)
      save()
    },
    true
  )
  const snippets = [
    null,
    [
      '整理周末拍摄清单',
      'Pixel',
      'pixel',
      '周末去海边拍日落，需要带什么？',
      '除了机身和广角镜头，记得带三脚架、备用电池、镜头布和防雨罩。建议日落前 40 分钟到机位。'
    ],
    [
      '优化画廊加载速度',
      'Field Notes',
      'claude',
      '首屏图片可以加载得更快吗？',
      '已将首屏之外的图片改为按需加载，封面仍优先请求。'
    ],
    [
      '对比导出方案',
      'Studio Index',
      'gem',
      '作品集应该用什么格式导出？',
      '网页预览使用 WebP，印刷文件保留原始分辨率并单独导出 TIFF。'
    ],
    [
      '归纳访谈里的设计反馈',
      'Atlas',
      'atlas',
      '大家对新版导航感觉怎样？',
      '受访者更容易找到最近项目，但希望把搜索入口放在顶部。'
    ],
    [
      '修复深色模式配色',
      'Render Lab',
      'gpt',
      '深色模式下的提示太暗了。',
      '已调整次要文字的对比度，保持主标题不变。'
    ],
    [
      '分类底片与扫描件',
      'Archive',
      'claude',
      '怎么把原片和扫描件对应起来？',
      '先按胶卷分目录，再以底片编号命名。扫描件和原片使用相同的编号。'
    ],
    [
      '核对构建环境',
      'Forge',
      'forge',
      '帮我确认本地构建环境。',
      '已检查 Node.js 和 pnpm 版本，均符合项目要求。'
    ]
  ]
  function renderThread() {
    const [title, project, asset, question, reply] = snippets[state.thread]
    $('.bar strong').textContent = title
    $('.bar small').textContent = project + ' · Mac mini'
    const name = { claude: 'Claude', gem: 'Gemini', gpt: 'Codex' }[asset] || project
    const author = element('div', name, 'author')
    author.prepend($('[data-asset="' + asset + '"]').cloneNode())
    $('.transcript').replaceChildren(
      element('div', question, 'bubble'),
      author,
      element('p', reply)
    )
  }
  function act(id, el) {
    if (id.startsWith('account-')) return routing.details(Number(id.slice(8)))
    if (id.startsWith('service-')) return info(id.slice(8))
    if (services[id]) return info(id)
    switch (id) {
      case 'resume': {
        const link = $('[data-action="go-compose"]')
        link.setAttribute('data-reopen', '')
        link.click()
        link.removeAttribute('data-reopen')
        break
      }
      case 'close':
        sheet.close()
        break
      case 'hosts':
        choices(
          '执行主机',
          ['Mac mini', state.offline?.resumed ? 'MacBook Pro' : 'MacBook Pro · 重连中'],
          'Mac mini',
          (_, i) => {
            if (i) go('offline')
          }
        )
        break
      case 'sync':
        notify('已从 Mac mini 更新集成状态')
        break
      case 'photo':
        panel('冰岛系列封面', [$('.cover img').cloneNode()])
        break
      case 'allow':
      case 'deny':
        decide(id === 'allow')
        break
      case 'copy':
        navigator.clipboard
          ?.writeText('pnpm build')
          .then(() => notify('已复制命令'))
          .catch(() => notify('请长按命令复制'))
        if (!navigator.clipboard) notify('请长按命令复制')
        break
      case 'example':
        $('#link').value = 'https://mac-mini.example.test/#demo'
        break
      case 'pair':
        pair()
        break
      case 'again':
        clearInterval(countdown)
        $('.approval-title p').textContent = '在手机和电脑上登录同一个 Tailscale 私网。'
        $('.pair-start').hidden = false
        $('.pair-code').hidden = true
        $('#link').value = ''
        break
      case 'confirm':
        clearInterval(countdown)
        $('.approval-title h1').textContent = '已连接 Mac mini'
        $('.approval-title p').textContent = '现在可以回到设备列表查看连接状态。'
        $('.pair-code').hidden = true
        $('.detail').scrollTop = 0
        break
      default:
        chatAction(id, el)
    }
  }
  let countdown
  function pair() {
    if ($('#link').value.trim() !== 'https://mac-mini.example.test/#demo')
      return notify('演示中请使用示例链接')
    $('.pair-start').hidden = true
    $('.pair-code').hidden = false
    $('.approval-title p').textContent = '请核对你的设备名称为 iPhone。'
    let seconds = 120
    button('confirm').disabled = false
    $('#expires').textContent = '等待电脑确认 · 2:00'
    $('.pair-code strong').textContent = '482 169'
    countdown = setInterval(() => {
      seconds--
      $('#expires').textContent =
        '等待电脑确认 · ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
      if (seconds === 0) {
        clearInterval(countdown)
        $('.pair-code strong').textContent = '已过期'
        $('#expires').textContent = '请在电脑上获取新的配对链接。'
        button('confirm').disabled = true
      }
    }, 1000)
  }
  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-do]')
    if (target) act(target.dataset.do, target)
  })
  let disconnected = page === 'offline'
  const records = () => (page === 'chat' ? 'chat' + (state.thread || 0) : page)
  const originalTitle = $('.bar strong')?.textContent
  function switchAccount(route) {
    const record = state[records()]
    const branches = record.branches ?? {}
    const { branches: prior, ...snapshot } = record
    branches[record.route.account] = snapshot
    const dest = branches[route.account] ?? {
      branch: true,
      context: record.context,
      resumed: record.resumed,
      draft: record.draft
    }
    delete branches[route.account]
    state[records()] = {
      ...dest,
      route,
      branches,
      firstMessage: record.firstMessage ?? record.messages?.[0]
    }
    $('.scroll').replaceWith(pristine.cloneNode(true))
    $('.bar strong').textContent = originalTitle
    if (page === 'chat' && state.thread) renderThread()
    setupChat()
    notify(dest.messages?.length ? '已切回会话' : '已切换账户，未发送消息')
  }
  function setupChat() {
    const record = (state[records()] ??= {})
    if (record.branch) {
      $('.scroll').className = 'scroll transcript'
      $('.scroll').replaceChildren(element('small', record.context || $('.bar strong').textContent))
    }
    if (pickerDemo && !demoOpened) {
      demoOpened = true
      routing.setup(record)
      routing.open(record, switchAccount)
    }
    if (record.draft !== undefined) draft.value = record.draft
    if (record.context && $('.context span')) $('.context span').textContent = record.context
    routing.setup(record)
    if ($('.progress')) {
      if (record.stopped) stopped($('.progress'), record)
      else if (record.messages?.length) $('.progress').remove()
    }
    disconnected = page === 'offline' && !record.resumed
    if (page === 'offline' && record.resumed) $('.sync').hidden = true
    for (const [i, message] of (record.messages || []).entries())
      appendMessage(message, record.sent?.[i] ?? record.route)
    if (record.messages?.length) showTask(record)
    draft.oninput = () => {
      record.draft = draft.value
      button('send').disabled = disconnected || !draft.value.trim()
      save()
    }
    draft.oninput()
  }
  function appendMessage(message, route) {
    const list = $('.scroll')
    if (list.classList.contains('starter')) {
      list.replaceChildren()
      list.className = 'scroll transcript'
      $('.bar strong').textContent = message.slice(0, 16)
    }
    list.append(
      element('div', message, 'bubble'),
      element('small', routing.label(route) + ' · 已发送')
    )
    list.scrollTop = list.scrollHeight
  }
  function stopped(row, record) {
    const resume = element('button', '继续执行', 'retry')
    resume.type = 'button'
    resume.onclick = () => {
      record.stopped = false
      save()
      if (record.messages?.length) showTask(record)
      else row.replaceWith(pristine.querySelector('.progress').cloneNode(true))
    }
    row.replaceChildren(element('small', '任务已停止'), resume)
  }
  function showTask(record) {
    const list = $('.scroll')
    $('.progress')?.remove()
    const row = element('div', '', 'progress')
    list.append(row)
    if (record.stopped) stopped(row, record)
    else {
      const stop = element('button', '停止', 'retry')
      stop.type = 'button'
      stop.dataset.do = 'stop'
      row.append(
        element('small', page === 'offline' ? 'MacBook Pro · 执行中' : 'Mac mini · 执行中'),
        stop
      )
    }
    list.scrollTop = list.scrollHeight
  }
  function chatAction(id, el) {
    const record = state[records()]
    switch (id) {
      case 'stop':
        record.stopped = true
        stopped($('.progress'), record)
        save()
        break
      case 'send': {
        if (disconnected || !draft.value.trim()) return
        const message = draft.value.trim()
        record.stopped = false
        record.messages ??= []
        record.messages.push(message)
        record.sent ??= []
        record.sent.push({ ...record.route })
        appendMessage(message, record.route)
        showTask(record)
        draft.value = ''
        draft.oninput()
        break
      }
      case 'prompt':
        draft.value = el.textContent
        draft.oninput()
        draft.focus()
        break
      case 'context':
        choices(
          '会话范围',
          ['Field Notes · 主工作区', 'Field Notes · gallery', '独立聊天'],
          $('.context span').textContent,
          (label) => {
            $('.context span').textContent = label
            record.context = label
            save()
          }
        )
        break
      case 'models':
        routing.open(record, switchAccount)
        break
      case 'tools': {
        const refs = ['$git-commit', '@Supabase']
        const labels = ['技能 · git-commit', 'MCP · Supabase']
        if ($('.diff') || $('.context span')?.textContent.startsWith('Field Notes')) {
          labels.push('文件 · src/cover.css', '文件 · src/gallery.ts')
          refs.push('@src/cover.css', '@src/gallery.ts')
        }
        choices('引用工具', labels, '', (_, i) => {
          draft.value += (draft.value && !draft.value.endsWith(' ') ? ' ' : '') + refs[i] + ' '
          draft.oninput()
          draft.focus()
        })
        break
      }
      case 'retry':
        button('retry').disabled = true
        $('.sync strong').textContent = '正在同步会话…'
        setTimeout(() => {
          disconnected = false
          record.resumed = true
          routing.setup(record)
          $('.sync').hidden = true
          draft.oninput()
          notify('已重连，草稿未发送')
        }, 900)
        break
    }
  }
  new MutationObserver(restore).observe(initial, {
    childList: true,
    subtree: true,
    characterData: true
  })
  if (draft && window.visualViewport) {
    const viewport = window.visualViewport
    viewport.addEventListener('resize', () => {
      if (viewport.scale !== 1) return
      form.style.setProperty('--visible-height', viewport.height + 'px')
      if (document.activeElement === draft) draft.scrollIntoView({ block: 'nearest' })
    })
  }
  document.addEventListener('DOMContentLoaded', restore)
})()

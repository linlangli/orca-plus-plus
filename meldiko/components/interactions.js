const nexus = (() => {
  const main = document.querySelector('main')
  const i = +main.dataset.number
  const q = (selector, root = main) => root.querySelector(selector)
  const all = (selector, root = main) => [...root.querySelectorAll(selector)]
  const at = (x, y, tag = '.layer') => q(`${tag}[data-xy="${x} ${y}"]`)
  const text = (x, y, value) => {
    let n = at(x, y, '.copy')
    if (n) {
      n.textContent = value
    }
    return n
  }
  const op = (v) => q(`button[data-op="${v}"]`)
  const src = (k) => q(`[data-source="${k}"]`)?.src
  const putImage = (n, k) => {
    let v = src(k)
    if (n && v) {
      n.src = v
    }
  }
  const form = q('#journey'),
    field = form.elements.review,
    result = q('output[data-bind]')
  const state = { flags: {} },
    onPaint = [],
    onClick = [],
    ready = []
  const models = [
    ['GPT-6.3 Astra', 'GPT-6.2 Sol', 'GPT-6.2 Astra'],
    ['Claude Opus', 'Claude Sonnet', 'Claude Haiku'],
    ['Gemini Pro', 'Gemini Flash'],
    ['GPT-6.2 Sol', 'Claude Sonnet']
  ]
  const levels = ['低', '中', '高', '极高'],
    picks = [9, 10, 21, 22],
    providers = ['个人', '工作', '主账户', '备用'],
    agents = ['Codex', 'Claude Code', 'Antigravity CLI', 'Codex']
  const aliases = () => state.accounts?.aliases || providers
  const describe = ([p, m, l], sep = ' · ') => aliases()[p] + sep + models[p][m] + sep + levels[l]
  const right = (el, value, end) => {
    if (!el) {
      return
    }
    el.textContent = value
    el.style.width = 'max-content'
    el.style.transform = `translateX(${end - Number(el.dataset.xy.split(' ')[0]) - el.offsetWidth}px)`
  }
  const paint = () => onPaint.forEach((fn) => fn(state))
  const save = () => {
    field.value = JSON.stringify(state)
  }
  const read = (val) => {
    if (!val) {
      return
    }
    try {
      Object.assign(state, JSON.parse(val))
      paint()
    } catch (error) {
      console.error(error)
    }
  }
  const tell = (value) => {
    let n = q('#toast')
    n.textContent = value
    n.hidden = false
    clearTimeout(n.timer)
    n.timer = setTimeout(() => (n.hidden = true), 1650)
  }
  function close() {
    all('.popup,.menu-scrim,.balloon').forEach((el) => el.remove())
  }
  function popup(x, y, w = 196) {
    close()
    let shade = document.createElement('div')
    shade.className = 'menu-scrim'
    shade.onclick = close
    let el = document.createElement('div')
    el.className = 'popup'
    el.setAttribute('role', 'group')
    el.style.cssText = `left:${x}px;top:${y}px;width:${w}px`
    main.append(shade, el)
    return el
  }
  function button(text, fn, chosen = false, parent) {
    let b = document.createElement('button')
    b.type = 'button'
    b.textContent = text
    b.onclick = fn
    if (chosen) {
      b.className = 'chosen'
    }
    parent?.append(b)
    return b
  }
  function menu(entries, current, select, x, y, w = 188) {
    let p = popup(x, Math.min(y, 914 - entries.length * 40), w)
    entries.forEach((v, k) =>
      button(
        v,
        () => {
          close()
          select(k, v)
          save()
        },
        k === current,
        p
      )
    )
    return p
  }
  function alternate(event, key, value) {
    let n = q(`[data-option="${key}"][data-value="${value}"]`)
    if (!n) {
      return false
    }
    if (event) {
      event.preventDefault()
    }
    save()
    n.click()
    return true
  }
  function markSwitch(b, on) {
    if (b) {
      b.setAttribute('aria-checked', String(on))
    }
  }
  function flag(b) {
    let label = b.getAttribute('aria-label')
    if (i === 45 || i === 46) {
      return (
        'skill-' + (i === 45 ? skills.findIndex((a) => label.endsWith(a[0])) : state.skill || 0)
      )
    }
    return `${i}/${label}`
  }
  function place(el, x, y, w, h, root = main.querySelector('.content')) {
    el.style.gridArea = [
      y + 1,
      x - (root.classList.contains('content') ? 267 : 0) + 1,
      `span ${h}`,
      `span ${w}`
    ].join(' / ')
    root.append(el)
  }
  function shortcut(b) {
    let a = b.dataset.op
    return a === 'home' || b.dataset.setting || b.dataset.action?.startsWith('nav-')
  }
  const skills = [
    [
      '界面审查',
      'ui-review',
      'Palette:9661ba',
      'Pixel',
      '检查页面',
      '在桌面和手机宽度下分别查看页面。',
      '检查文字截断、元素重叠和可点击区域。',
      '给出问题所在的页面和截图，再按影响排序。'
    ],
    [
      '图片优化',
      'image-optimize',
      'Aperture:3176BD',
      'Pixel、Forge',
      '检查资源',
      '记录原始大小和尺寸。',
      '比较压缩前后的文件大小和观感。',
      '保留原图和优化建议。'
    ],
    [
      '阅读笔记',
      'reading-notes',
      'FileType:AF681E',
      'Atlas',
      '整理笔记',
      '保留标题、作者和原文链接。',
      '分开整理主要论点和支撑材料。',
      '列出仍需核实的问题。'
    ],
    [
      '提交检查',
      'preflight',
      'TestTubeDiagonal:17885B',
      'Forge',
      '检查改动',
      '确认工作树中的修改。',
      '记录构建结果。',
      '汇总可能影响提交的问题。'
    ],
    [
      '文档整理',
      'document-sort',
      'BookOpen:666666',
      '全部 Bots',
      '归档规则',
      '识别项目和会议记录。',
      '按日期整理并保留来源。',
      '遇到同名文档时先询问。'
    ]
  ]
  const servers = [
    [
      '浏览器',
      'Globe:296AB0',
      'stdio',
      'Pixel',
      [
        '打开页面',
        'navigate',
        '读取快照',
        'snapshot',
        '列出标签',
        'list_tabs',
        '截取页面',
        'screenshot',
        '点击元素',
        'click',
        '输入内容',
        'type'
      ]
    ],
    ['设计资源', 'Boxes:8C60AB', 'HTTP', 'Pixel', []],
    [
      '文档检索',
      'Folder:AF681E',
      'HTTP',
      'Atlas',
      [
        '查找文档',
        'search_docs',
        '打开文档',
        'read_doc',
        '查看目录',
        'list_docs',
        '查询历史',
        'get_history'
      ]
    ]
  ]
  let next = q(`[data-setting="${main.dataset.current}"]`)
  if (next) {
    next.setAttribute('aria-current', 'page')
  }
  if (((i < 26 && i !== 19) || [34, 35, 44].includes(i)) && i !== 2) {
    let panel = q('.rail') || q('.wide')
    ;['#ff605b', '#ffbd44', '#2bcc51'].forEach((color, k) => {
      let a = document.createElement('span')
      a.className = 'traffic'
      a.style.background = color
      a.style.borderRadius = '50%'
      if (panel) {
        place(a, 62 + k * 20, 21, 12, 12, panel)
      }
    })
    main.onpointermove = (e) => main.classList.toggle('at-top', e.clientY < 53)
    main.onpointerleave = () => main.classList.remove('at-top')
  }
  function hydrate() {
    for (let b of all('.switch')) {
      let value = state.flags[flag(b)] ?? b.dataset.initial === 'true'
      if (i === 46 && state.skill === 4 && state.flags[flag(b)] === undefined) {
        value = false
      }
      markSwitch(b, value)
    }
    if (state.name) {
      for (let n of all('.user-name')) {
        n.textContent = state.name
        n.style.width = 'max-content'
      }
    }
    if (state.picture) {
      for (let n of all('.user-photo')) n.src = state.picture
    }
    const custom = state.models?.[i]
    if (custom && [26, 30, 32, 33, 42, 59].includes(i)) {
      let field = all('.copy').find(
        (n) => /Astra|Claude|Gemini/.test(n.textContent) && n.textContent.includes('·')
      )
      right(field, describe(custom), 1212)
    }
    if (picks.includes(i)) {
      picker()
    }
    if (state.applied) {
      composer(state.applied)
    }
    if (i === 5 && [6, 7].includes(state.previous)) {
      for (let n of all('.float .layer')) {
        if (['20 159', '269 175'].includes(n.dataset.xy))
          n.style.transform = 'translateY(' + (state.previous - 5) * 55 + 'px)'
      }
    }
    if (i === 32 && [0, 2].includes(state.bot)) {
      let f = state.bot === 2,
        bot = f ? 'Forge' : 'Atlas'
      putImage(at(522, 157, 'img'), f ? 'ember' : 'orbit')
      text(524, 81, `编辑 ${bot}`)
      text(833, 169, bot)
      text(1074, 88, f ? '待确认' : '空闲')
      text(
        539,
        295,
        f
          ? '你负责项目构建和检查。先确认工作树和改动范围。'
          : '你负责整理阅读材料和研究结果。先核对来源。'
      )
      text(539, 321, f ? '完成后汇总测试和构建结果。' : '归纳主要观点，单独列出需要核实的内容。')
      if (!custom) {
        right(at(1025, 479), describe(f ? [1, 0, 1] : [2, 0, 1]), 1212)
      }
      right(at(1092, 530), f ? '提交检查、图片优化' : '阅读笔记', 1212)
      right(at(1105, 581), f ? '浏览器' : '文档检索', 1212)
    }
    if (i === 42) {
      let bot = state.chosen ?? 1
      let check = at(1225, 463, 'img')
      if (check) {
        check.style.transform = 'translateY(' + (bot - 1) * 50 + 'px)'
      }
      if (state.created) {
        all('.copy')
          .filter((n) => n.textContent.includes('Field Notes    /'))
          .forEach((n) => (n.textContent = 'Field Notes    /    web/mobile-preview'))
      }
    }
    if (i === 23 && state.session) {
      let bot = ['Atlas', 'Pixel', 'Forge'][state.chosen ?? 1]
      all('.copy').forEach((el) => {
        let s = el.textContent
        if (s === '新聊天' || s === '想聊点什么？') {
          el.textContent = '检查手机布局'
        }
        if (s.includes('独立聊天')) {
          el.textContent =
            s.length > 4
              ? 'Field Notes / ' + (state.created ? 'web/mobile-preview' : 'web/portfolio')
              : '项目会话'
        }
        if (s.startsWith('给 Atlas')) {
          el.textContent = s.replace('Atlas', bot)
        }
      })
      for (let image of all('img')) {
        if (image.width === 48) putImage(image, ['orbit', 'iris', 'ember'][state.chosen ?? 1])
      }
    }
    if (i === 46 && state.skill) {
      let row = skills[state.skill]
      all('.content .copy').forEach((el) => {
        let s = el.textContent,
          k = skills[0].indexOf(s)
        if (k === 3) {
          right(el, row[3], 1212)
        } else if (k >= 0) {
          el.textContent = row[k]
        } else if (s.includes('ui-review')) {
          el.textContent = s.replace('ui-review', row[1])
        } else if (s === 'Field Notes' && state.skill > 1) {
          el.textContent = '主机通用'
        }
      })
      putImage(q('img[data-xy^="541 "]'), row[2])
    }
    if (i === 47 && state.sourceGit) {
      let icon = at(1224, 263, 'img')
      if (icon) {
        icon.style.transform = 'translateY(53px)'
      }
      all('.content .copy').forEach((n) => {
        if (n.textContent === '来源路径') {
          n.textContent = '仓库地址'
        }
        if (n.textContent.startsWith('~/Downloads/')) {
          n.textContent = 'https://example.com/skills/ui-review'
        }
      })
      putImage(q('img[data-xy$=" 394"]'), 'Github:444444')
    }
    if (i === 49 && state.stdio) {
      let icon = at(1225, 356, 'img')
      if (icon) {
        icon.style.transform = 'translateY(51px)'
      }
      all('.content .copy').forEach(
        (n) =>
          (n.textContent =
            {
              服务器地址: '启动命令',
              'https://design.example.com/mcp': 'design-mcp',
              身份验证: '环境变量',
              'Bearer Token': '变量值',
              访问令牌: '变量名'
            }[n.textContent] || n.textContent)
      )
    }
    if (i === 50) {
      permissions()
    }
    if (i === 37 && state.pair) {
      all('.copy[data-xy$=" 279"]').forEach((n, j) => (n.textContent = state.pair[j]))
    }
  }
  function permissions() {
    let k = state.server ?? 1,
      server = servers[k]
    if (k !== 1) {
      putImage(q('img[data-xy^="541 "]'), server[1])
      for (let n of all('.content .layer')) {
        let [x, y] = n.dataset.xy.split(' ').map(Number)
        if (k === 2 && y >= 532 && y < 631) {
          n.hidden = true
          continue
        }
        if (!n.matches('.copy')) {
          continue
        }
        n.textContent =
          {
            设计资源: server[0],
            HTTP: server[2],
            Pixel: server[3],
            '6 个工具': k === 2 ? '4 个工具' : '共 12 项'
          }[n.textContent] || n.textContent
        if ((x === 525 || x === 741) && y >= 350 && y <= 610) {
          n.textContent =
            server[4][Math.round((y - 354) / 48) * 2 + (x === 741 ? 1 : 0)] || n.textContent
        }
      }
    }
    for (const [j, b] of all('[data-op=permission]').entries()) {
      if (k === 2 && j >= 4) {
        b.hidden = true
        continue
      }
      let policy = state.flags[`permission-${k}-${j}`] ?? [1, 1, 1, 2, 2, 0][j]
      let t = q('.copy', b),
        bg = q('.swatch', b)
      if (t) {
        t.textContent = ['禁用', '允许', '每次询问'][policy]
        t.style.color = ['var(--secondary)', '#186b51', '#985418'][policy]
        t.style.width = '84px'
        t.style.textAlign = 'center'
        t.style.gridColumn = '12 / span 84'
      }
      if (bg) {
        bg.style.background = ['var(--control)', 'var(--positive-surface)', '#f6e9dd'][policy]
      }
      if (k !== 1) {
        b.setAttribute('aria-label', server[4][j * 2] + '权限')
      }
    }
  }
  function setAgent(p, m, container) {
    const n = q('.executor-bg', container)
    if (!n) {
      return
    }
    let j = p === 3 && m === 1 ? 1 : p,
      w = [78, 116, 128, 78][j],
      delta = n.offsetWidth - w
    let others = [n, n.nextElementSibling, n.nextElementSibling?.nextElementSibling]
    if (others[2]?.classList.contains('copy')) {
      others[2].textContent = agents[j]
    }
    others.forEach((el) => {
      if (el) {
        el.style.transform = 'translateX(' + delta + 'px)'
      }
    })
    n.style.width = `${w}px`
  }
  const initial = (p) => [p, 0, p ? 1 : 2]
  function picker() {
    let p = picks.indexOf(i),
      v = state.pick?.[0] === p ? state.pick : initial(p)
    let mainModel = v[1],
      level = v[2],
      scope = q('.float')
    all('button[data-op^="model"]', scope).forEach((b, k) => {
      b.setAttribute('aria-pressed', k === mainModel)
      b.classList.add('no-fill')
      let name = q('.copy', b)
      if (name) {
        name.style.fontWeight = k === mainModel ? 560 : 420
      }
    })
    for (let n of all('.chosen-model,[data-xy="1073 498"]', scope)) {
      n.style.transform = 'translateY(' + mainModel * 44 + 'px)'
    }
    let active = [...scope.querySelectorAll('[data-op^=level]')]
    active.forEach((b, k) => {
      let e = q('.copy', b)
      e.style.fontWeight = k === level ? 560 : 440
      e.style.color = k === level ? 'var(--ink)' : 'var(--secondary)'
      b.classList.add('no-fill')
      b.setAttribute('aria-pressed', k === level)
    })
    for (let n of all('.effort-current,.effort-bg', scope)) {
      let x = Number(n.dataset.xy.split(' ')[0])
      n.style.transform = `translateX(${773 + level * 79 + (n.matches('.effort-current') ? 1 : 0) - x}px)`
    }
    for (let k = 0; k < 4; k++) {
      let n = at(700, 495 + k * 44, '.copy')
      if (n) {
        n.textContent = aliases()[k]
      }
    }
    setAgent(p, mainModel, scope)
  }
  function composer(v) {
    let field = q('.composer-choice')
    if (!field) {
      return
    }
    let [p, m, l] = v
    right(
      field,
      describe(v, '   '),
      Number(field.closest('button')?.dataset.xy.split(' ')[0] || 906) + 177
    )
    setAgent(p, m, field.closest('section'))
    let b = all('button[data-op="8"]').find((b) => b.getAttribute('aria-label') === '查看当前额度')
    if (b) {
      let nodes = all('.copy', b),
        bg = q('.balance-bg', b)
      if (nodes.length >= 2) {
        nodes[0].textContent = p === 3 ? '余额' : '剩余'
        nodes[1].textContent = ['78%', '34%', '86%', '¥128.60'][p]
        nodes.forEach((n) => (n.style.color = p === 1 ? '#985418' : '#146c50'))
      }
      if (bg) {
        bg.style.width = `${p === 3 ? 106 : 82}px`
        bg.style.background = p === 1 ? '#f6e9dd' : 'var(--positive-surface)'
      }
    }
  }
  function searchSkills(b) {
    const a = document.createElement('input')
    a.className = 'edit'
    a.placeholder = '搜索技能'
    a.setAttribute('aria-label', '搜索技能')
    place(a, 560, 148, 636, 36)
    const restore = () => {
      a.remove()
      for (let n of all('[data-filtered]')) {
        n.style.opacity = ''
        n.style.pointerEvents = ''
        n.removeAttribute('data-filtered')
      }
    }
    a.focus()
    a.oninput = () => {
      for (let n of all('.content [data-xy]')) {
        let y = +n.dataset.xy.split(' ')[1]
        if (y < 267 || (y >= 380 && y < 470) || y > 637) {
          continue
        }
        let j = y < 380 ? Math.floor((y - 267) / 54) : 2 + Math.floor((y - 470) / 54)
        let ok = skills[j]?.join('').toLowerCase().includes(a.value.toLowerCase()) ?? true
        n.setAttribute('data-filtered', '')
        n.style.opacity = ok ? '' : '0'
        if (n.matches('button')) {
          n.style.pointerEvents = ok ? '' : 'none'
        }
      }
    }
    a.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        restore()
      }
      if (e.key === 'Enter') {
        let v = skills.find((r) => r.join('').toLowerCase().includes(a.value.toLowerCase()))
        if (v) {
          restore()
          q(`button[aria-label="${v[0]}"]`)?.click()
        }
      }
    }
  }
  function handle(ev) {
    const b = ev.target.closest('button[data-op]')
    if (!b) {
      return
    }
    let k = b.dataset.op,
      l = b.getAttribute('aria-label'),
      t = +k
    if (!i) {
      return
    }
    if (k === 'home' && state.home && state.home !== 1 && alternate(ev, 'return', state.home)) {
      return
    }
    if (
      (t >= 26 && i <= 25 && ![5, 8, ...picks].includes(i)) ||
      (t === 51 && [31, 32, 33, 34, 35, 40, 41, 42, 43, 44].includes(i))
    ) {
      state.home = i
    }
    if (b.dataset.setting === 'usage') {
      delete state.stats
    }
    if (k === 'toggle') {
      markSwitch(b, b.getAttribute('aria-checked') !== 'true')
      state.flags[flag(b)] = b.getAttribute('aria-checked') === 'true'
    }
    if (k === 'reject') {
      state.message = '本次执行已拒绝 · 演示'
    }
    if (['reconnect', 'test', 'sync'].includes(k)) {
      tell({ reconnect: '已重新连接', test: '连接正常', sync: '额度已刷新' }[k] + ' · 演示数据')
    }
    if (k === 'refresh') {
      state.pair = String(100000 + Math.floor(Math.random() * 900000))
      hydrate()
    }
    if (k === 'chooseBot') {
      state.chosen = ['Atlas', 'Pixel', 'Forge'].indexOf(l.split(' ')[1])
      hydrate()
    }
    if (t === 42 && !picks.includes(i)) {
      state.created = i === 41
      if (i === 41 && state.flags['41/创建后打开'] === false) {
        alternate(ev, 'trees', 40)
        return
      }
    }
    if (k === 'startSession') {
      state.session = true
    }
    if (t === 23) {
      state.session = false
    }
    if (t === 46) {
      state.skill = Math.max(
        0,
        skills.findIndex((a) => l.endsWith(a[0]))
      )
    }
    if (k === 'loadSkill') {
      state.skill = 0
    }
    if (t === 50) {
      state.server =
        i === 48
          ? Math.max(
              0,
              servers.findIndex((a) => l.startsWith(a[0]))
            )
          : 1
    }
    if (k === 'permission') {
      let j = all('button[data-op=permission]').indexOf(b),
        key = `permission-${state.server ?? 1}-${j}`
      menu(
        ['禁用', '允许', '每次询问'],
        state.flags[key] ?? [1, 1, 1, 2, 2, 0][j],
        (k) => {
          state.flags[key] = k
          permissions()
        },
        1042,
        +b.dataset.xy.split(' ')[1] + 40,
        172
      )
    }
    if (k === 'git' || k === 'local' || k === 'transport') {
      const section = q('.content')
      if (!section.original) {
        section.original = section.innerHTML
      }
      section.innerHTML = section.original
      if (k === 'transport') {
        state.stdio = l === 'stdio'
      } else {
        state.sourceGit = k === 'git'
      }
      hydrate()
    }
    if (k === 'search') {
      searchSkills(b)
    }
    if (k === 'botmenu') {
      let j = ['Atlas', 'Pixel', 'Forge'].indexOf(l.split(' ')[0])
      menu(
        [`编辑 ${l.split(' ')[0]}`, j === 2 ? '查看审批' : '前往会话'],
        -1,
        (n) => {
          state.bot = j
          alternate(null, 'bot', n ? [4, 1, 34][j] : 32)
        },
        1079,
        303 + 56 * j
      )
    }
    if (t === 32 && !picks.includes(i)) {
      state.bot = 1
    }
    if (
      i === 32 &&
      l === '前往会话' &&
      state.bot !== undefined &&
      alternate(ev, 'session', [4, 1, 34][state.bot])
    ) {
      return
    }
    if (t === 9 && !picks.includes(i)) {
      state.origin = i === 62 ? 26 : i
      let v = [26, 30, 32, 33, 42].includes(i)
        ? state.models?.[i] || (i === 33 ? [2, 0, 1] : initial(0))
        : state.applied || (i === 11 ? initial(1) : initial(0))
      state.pick = v.slice()
      if (v[0] && alternate(ev, 'route', picks[v[0]])) {
        return
      }
    }
    if (picks.includes(i)) {
      let p = picks.indexOf(i)
      if (!state.pick || state.pick[0] !== p) {
        state.pick = initial(p)
      }
      if (picks.includes(t) && t !== i) {
        state.pick = initial(picks.indexOf(t))
      }
      if (k.startsWith('model')) {
        state.pick[1] = +k.slice(5)
        picker()
      }
      if (k.startsWith('level')) {
        state.pick[2] = +k.slice(5)
        picker()
      }
      if (k === 'apply') {
        let origin = state.origin || 1
        if ([26, 30, 32, 33, 42].includes(origin)) {
          state.models ??= {}
          state.models[origin] = state.pick.slice()
          if ([26, 30].includes(origin)) {
            let [acc, model, eff] = state.pick
            state.models[26] = state.models[30] = state.models[59] = state.pick.slice()
            state.accounts ??= {}
            state.accounts.base = state.pick.slice()
            state.accounts.prefs ??= [
              [0, 2],
              [0, 1],
              [0, 1],
              [0, 2]
            ]
            state.accounts.prefs[acc] = [model, eff]
          }
        } else {
          state.applied = state.pick.slice()
        }
        if (origin !== 1 && origin !== 11 && alternate(ev, 'apply-to', origin)) {
          return
        }
      }
    }
    if (l === '右栏全屏' || t === 24) {
      state.tool = i
    }
    if (l === '退出全屏' || (i === 24 && l === '关闭菜单')) {
      if (state.tool && alternate(ev, 'panel', state.tool)) {
        return
      }
    }
    if (l === '收起右栏') {
      state.panel = i
    }
    if (l === '展开右栏' && state.panel && alternate(ev, 'panel', state.panel)) {
      return
    }
    if (l === '收起左栏' && t === 20) {
      state.narrowFrom = i
    }
    if (
      l === '展开左栏' &&
      i === 20 &&
      state.narrowFrom &&
      alternate(ev, 'panel', state.narrowFrom)
    ) {
      return
    }
    if (t === 5) {
      state.previous = i
    }
    if (i === 55 && k === 'drill') {
      state.originUsage = i
    }
    for (const fn of onClick) {
      fn({ ev, b, k, l, t })
    }
    save()
  }
  main.addEventListener('click', handle)
  if (i === 39) {
    let hold
    const openActions = (id) => {
      state.mobileTarget = id
      save()
      q('[data-action="mobile-project-menu"]').click()
    }
    for (const target of all('[data-mobile]')) {
      const id = target.dataset.mobile
      if (id !== 's0') target.addEventListener('click', () => openActions(id))
      target.addEventListener('pointerdown', () => {
        clearTimeout(hold)
        hold = setTimeout(() => openActions(id), 480)
      })
      for (const type of ['pointerup', 'pointercancel', 'pointerleave'])
        target.addEventListener(type, () => clearTimeout(hold))
    }
  }
  main.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && q('.popup')) {
      e.preventDefault()
      close()
    }
  })
  new MutationObserver(() => read(result.value)).observe(result, {
    subtree: true,
    childList: true,
    characterData: true
  })
  field.addEventListener('input', () => read(field.value))
  onPaint.push(hydrate)
  document.addEventListener('DOMContentLoaded', () => {
    ready.forEach((fn) => fn())
    paint()
  })
  return {
    main,
    i,
    q,
    all,
    at,
    text,
    src,
    putImage,
    op,
    state,
    onPaint,
    onClick,
    paint,
    ready,
    save,
    button,
    close,
    menu,
    popup,
    alternate,
    tell,
    markSwitch,
    place,
    models,
    levels,
    describe,
    right,
    aliases,
    agents
  }
})()

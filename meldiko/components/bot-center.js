function createBotCenter(api) {
  const { main, root, board, data, info, ic, esc, img, fill, render, toast } = api
  const $ = (s) => main.querySelector(s)
  const manager = [
    'bots',
    'create-bot',
    'edit-bot',
    'bot-tools',
    'bot-memory',
    'bot-tasks',
    'bot-delete',
    'bot-model'
  ].includes(board)
  const roles = ['按需审批', '只读', '自动执行']
  const skills = ['界面审查', '图片优化', '阅读笔记', '提交检查', '文档整理']
  const servers = ['浏览器', '设计资源', '文档检索', 'GitHub']
  const statuses = ['空闲', '运行中', '待确认', '异常', '停用']
  const tones = ['green', 'blue', 'orange', 'red', 'mut']
  const avatars = ['atlas', 'pixel', 'forge', 'mint', 'rose', 'gold']
  const fmt = info.locale
  const baseBots = [
    [
      'atlas',
      'Atlas',
      '研究与整理',
      '查证来源，按主题归纳结论。对无法验证的信息标明不确定性。',
      [2, 0, 1],
      [2],
      [2],
      1
    ],
    [
      'pixel',
      'Pixel',
      '界面设计与前端',
      '负责界面设计和前端实现。先读项目设计规范，复用已有组件。完成后核对桌面和手机布局，并说明改动。',
      [0, 0, 2],
      [0, 1],
      [0, 1],
      0
    ],
    [
      'forge',
      'Forge',
      '构建与检查',
      '检查构建和版本状态。执行写入前确认工作目录，保留现有改动。',
      [1, 0, 1],
      [3],
      [2],
      0
    ],
    [
      'mint',
      'Muse',
      '视觉素材',
      '整理图片、摄影参考和配色，输出可追溯的素材清单。',
      [2, 1, 1],
      [1],
      [1],
      1
    ],
    [
      'gold',
      'Vector',
      '数据分析',
      '整理指标，区分输入和输出，并说明统计口径。',
      [0, 1, 2],
      [2],
      [2],
      1
    ]
  ]
  const note = (id, text, source, when = '12/16') => ({ id, text, source, when })
  function seed() {
    const entries = baseBots
      .map(([avatar, name, role, instructions, model, skill, mcp, permit], i) => ({
        id: 'b' + i,
        avatar,
        name,
        role,
        instructions,
        model,
        skill,
        mcp,
        permit,
        usage: info.allNames[3].indexOf(name),
        disabled: i === 4,
        fault: i === 3,
        notes:
          i === 1
            ? [
                note('n1', '偏好紧凑列表，少用带边框的卡片。', '工作台布局'),
                note('n2', '先给出可预览的设计稿，确认后再改业务代码。', '设计评审', '12/12'),
                note('n3', '我说的「两端」是指电脑和手机。', '跨设备预览', '12/08')
              ]
            : [
                note(
                  'n0',
                  [
                    '研究结论需要附可回溯的来源。',
                    '',
                    '先列出检查结果，再说明失败原因。',
                    '图片说明补充裁切焦点。',
                    '用量统计区分输入和输出。'
                  ][i],
                  ['调研笔记', '', '构建检查', '图片裁切', '用量统计'][i],
                  '12/10'
                )
              ],
        threads: []
      }))
      .filter((_, i) => api.host === 0 || (api.host === 1 ? i < 2 : i === 1 || i === 2))
    const projectNotes = {
      p0:
        api.host === 0
          ? [
              note('f1', '封面使用冰岛南岸的小屋，标题靠左下，裁切时保留屋顶。', '冰岛摄影集首页'),
              note('f2', '优先加载首屏封面，其余摄影作品延迟加载。', '优化图片加载', '12/15')
            ]
          : [
              note(
                'f3',
                api.host === 1
                  ? '统一使用线性图标，字号跟随工作台。'
                  : '摄影作品按拍摄地点和年份归档。',
                '项目约定'
              )
            ]
    }
    const threads = {}
    if (!api.host) {
      const pixel = entries.find((x) => x.id === 'b1')
      pixel.threads.push(-12, -10, -11)
      const preference = note(
        'n4',
        '状态标签用小圆点和文字，只给选中行加底色。',
        '任务状态配色',
        '刚刚'
      )
      pixel.notes.unshift(preference)
      threads[-12] = {
        owner: pixel.id,
        title: preference.source,
        palette: true,
        savedFact: preference.id,
        sample: [
          '把上次定的五种任务状态做成色板，我想对比一下深浅模式。',
          '用蓝色表示运行中，紫色表示排队。点右侧的深色或浅色，就能在工作台里对比效果。',
          '以后状态标签只用小圆点和文字，底色留给选中的那一行。',
          '好，我会把颜色用在圆点上，保留文字标签，让选中行更容易辨认。'
        ]
      }
      threads[-10] = {
        owner: pixel.id,
        title: '整理组件规范',
        active: true,
        sample: [
          '帮我把这周确认的组件样式整理成一份清单。',
          '我在核对按钮、图标和列表间距，会把需要确认的差异单独标出来。'
        ]
      }
      threads[-11] = {
        owner: pixel.id,
        title: '对比两版图标',
        active: true,
        sample: ['对比两组侧栏图标在小尺寸下的辨识度。', '正在检查图标在深浅两种外观下的表现。']
      }
    }
    return {
      entries,
      next: 10,
      projectNotes,
      invites: {},
      threads,
      handoffs: {},
      selected: 'b1',
      config: {}
    }
  }
  const state = () => ((data.botCenter ??= {})[api.host] ??= seed())
  const list = () => state().entries.filter((b) => !b.removed)
  const find = (id) => state().entries.find((b) => b.id === id)
  const selected = () => list().find((b) => b.id === state().selected) || list()[0]
  const assigned = (n) => find(state().threads[n]?.owner || (n === -2 ? 'b2' : undefined))
  const current = () => assigned(api.session)
  const projectList = () =>
    data.projectTrees?.[api.host]?.items.filter((v) => v.id[0] === 'p' && !v.removed) || []
  const sessionRow = (n) => data.projectTrees?.[api.host]?.items.find((s) => s.n === n)
  const tree = (n) =>
    data.projectTrees?.[api.host]?.items.find((t) => t.id === sessionRow(n)?.parent)
  const projectFor = (n) => projectList().find((p) => p.id === tree(n)?.parent)
  const avatar = (b, size = 24) => {
    if (!b) return ic('Bot', size, 'mut')
    if (b.custom)
      return `<img class="ba-picture" width="${size}" height="${size}" src="${esc(b.custom)}" alt="">`
    const n = avatars.indexOf(b.avatar)
    return `<span class="ba-face tone-${b.avatar}">${img(avatars[n % 3] || 'pixel', size)}</span>`
  }
  const modelTitle = (b) => info.modelSet[b.model[0]][b.model[1]]
  const accountName = (i) => data.accounts?.aliases?.[i] || info.profiles[i]
  const modelInfo = (b) =>
    `${accountName(b.model[0])} · ${modelTitle(b)} · ${info.levels[b.model[2]]}`
  const blocked = (type, i) =>
    data.flags[`${type === 'skill' ? 'skill' : 'srv'}-${i}`] === false ||
    (type === 'skill' && i === 4 && data.flags['skill-4'] !== true) ||
    (type === 'mcp' && i === 3 && !data.connected)
  function inScope(type, i, target) {
    const id = data.scopes?.[api.host]?.[(type === 'skill' ? 'skill-' : 'srv-') + i]?.id
    return !id || id === target
  }
  const linked = (b, type) => b[type].filter((i) => !blocked(type, i) && inScope(type, i, b.id))
  const status = (b) =>
    b.disabled
      ? 4
      : b.fault
        ? 3
        : running(b).length
          ? 1
          : !api.host && b.id === 'b2' && !data.approval
            ? 2
            : 0
  const running = (b) => [
    ...b.threads.filter((n) => state().threads[n]?.active),
    ...invites.running(b)
  ]
  const statLabel = (b) =>
    statuses[status(b)] +
    (running(b).length > 1 && status(b) === 1 ? ' · ' + running(b).length : '')
  const indicator = (b) => {
    const s = status(b)
    return `<span class="ba-status ${tones[s]}">${s === 1 ? ic('LoaderCircle', 12, 'spin') : s === 3 ? ic('CircleAlert', 13) : '<i class="pin"></i>'}${statLabel(b)}</span>`
  }
  const action = (k, body, cl = '', label = '', disabled = false) =>
    `<button type="button" data-ba="${k}" class="${cl}" ${label ? `title="${esc(label)}" aria-label="${esc(label)}"` : ''}${disabled ? ' disabled' : ''}>${body}</button>`
  const iconButton = (k, g, label, size = 15) => action(k, ic(g, size), 'ib', label)
  const nameOf = (n) =>
    sessionRow(n)?.name || state().threads[n]?.title || api.names()[n] || '临时聊天'
  const describe = (title, sub) =>
    `<span class="stack"><b>${esc(title)}</b><small>${esc(sub)}</small></span>`
  let tipVisible = board === 'bot-context' || board === 'context-low'
  if (tipVisible) {
    const dismiss = () => {
      tipVisible = false
      $('.context-meter')?.classList.remove('demo')
    }
    main.addEventListener('pointerdown', dismiss, { once: true })
    document.addEventListener('keydown', dismiss, { once: true })
  }
  let layer,
    form,
    picker = '',
    search = '',
    filter = 'all',
    order = '',
    up = false,
    focus = '',
    dragged = '',
    hoverTimer,
    hideTimer,
    held,
    ignore = 0,
    initial = false
  const invites = createProjectInvites(api, {
    state,
    list,
    find,
    projectFor,
    action,
    avatar,
    modelTitle,
    included,
    indicator,
    position,
    dispatch,
    get layer() {
      return layer
    },
    overlay(value) {
      layer = value
    },
    focus(selector) {
      focus = selector
    }
  })
  const totals = info.stat({ ...info.seedState(), period: 0, by: 3, filter: null }).ar
  const stats = (b) => (b.usage == null ? null : totals.find((x) => x.id === b.usage))
  const titleFor = (n) => state().threads[n]?.title
  const persona = (n) =>
    assigned(n)?.name ||
    api.cli(...(n === api.session ? api.config() : state().config[n] || api.defaultModel()))
  function rail() {
    return list()
      .filter((b) => !b.disabled)
      .map(
        (
          b
        ) => `<div data-agent="${b.id}" draggable="true" class="ba-rail fl ${isPrivate(api.session) && current() === b ? 'cur' : ''}">
      ${action('chat ' + b.id, avatar(b, 21) + `<span class="el">${esc(b.name)}</span>`, 'ba-identity', b.name)}
      ${action('status ' + b.id, indicator(b), 'ba-state', b.name + ' · ' + statLabel(b))}
    </div>`
      )
      .join('')
  }
  function trend(v) {
    if (!v?.total) return ''
    const mx = Math.max(...v.days)
    const path = v.days.map((n, i) => `${1 + i * 10},${20 - (17 * n) / mx}`).join(' ')
    return `<svg class="ba-plot" width="62" height="22" viewBox="0 0 62 22" aria-hidden="true"><polygon points="1,22 ${path} 61,22" fill="currentColor" opacity=".09"/><polyline points="${path}" stroke="currentColor" stroke-linejoin="round" stroke-width="1.4" fill="none"/></svg>`
  }
  function filtered() {
    const rows = list().filter(
      (b) =>
        (filter === 'all' || status(b) === +filter) &&
        [b.name, b.role, modelTitle(b)]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase())
    )
    const value = (b) =>
      order === 'tokens'
        ? stats(b)?.total || 0
        : order === 'status'
          ? status(b)
          : linked(b, order).length
    if (order) rows.sort((a, b) => (up ? 1 : -1) * (value(a) - value(b)))
    return rows
  }
  function table() {
    const rows = filtered()
    const head = (label, k) =>
      action(
        'sort ' + k,
        label + (order === k ? ic(up ? 'ChevronUp' : 'ChevronDown', 12) : ''),
        'ba-sort'
      )
    return (
      `<div class="ba-cols ba-label"><span>名称与职责</span><span>默认模型</span>${head('SKILL', 'skill')}${head('MCP', 'mcp')}${head('近 7 天 Token', 'tokens')}${head('状态', 'status')}<span></span></div>` +
      (rows
        .map(
          (
            b
          ) => `<div data-agent="${b.id}" draggable="${!order && !search && filter === 'all'}" class="ba-cols ba-row ${selected() === b ? 'is-selected' : ''}">
      ${action('select ' + b.id, avatar(b, 32) + describe(b.name, b.role || '个人助手'), 'ba-who')}
      ${action('model ' + b.id, describe(modelTitle(b), `${accountName(b.model[0])} · ${info.levels[b.model[2]]}`), 'ba-cell', '修改默认模型')}
      ${['skill', 'mcp'].map((k) => action(k + ' ' + b.id, ic(k === 'skill' ? 'Layers' : 'Cable', 14, 'mut') + linked(b, k).length, 'ba-cell tally', '配置 ' + k.toUpperCase())).join('')}
      ${action('usage ' + b.id, trend(stats(b)) + `<span>${fmt(stats(b)?.total || 0)}</span>`, 'ba-usage', '查看用量')}
      ${action('status ' + b.id, indicator(b), 'ba-cell', statLabel(b))}
      ${iconButton('menu ' + b.id, 'Ellipsis', b.name + ' 操作', 17)}</div>`
        )
        .join('') ||
        `<div class="ba-blank">没有符合条件的 Bot ${action('reset', '清除筛选', 'blue')}</div>`)
    )
  }
  function tasks(b) {
    const live = invites.running(b)
    const rows = (data.projectTrees?.[api.host]?.items || []).filter(
      (s) =>
        s.n != null && live.includes(s.n) && !s.archived && !tree(s.n)?.archived && projectFor(s.n)
    )
    const result = rows.map((v) => {
      return {
        n: v.n,
        title: v.name,
        place: '项目邀请 · ' + locationOf(v.n),
        active: true,
        invited: b.id
      }
    })
    if (b.id === 'b2' && !api.host && assigned(-2) === b && !rows.find((v) => v.n === -2))
      result.unshift({
        n: -2,
        title: '检查首页构建',
        place: data.approval ? 'Bot 聊天 · ' + data.approval : 'Bot 聊天 · 待审批',
        waiting: !data.approval
      })
    for (const id of b.threads) {
      const t = state().threads[id]
      result.push({
        n: id,
        title: nameOf(id),
        place: t.origin ? '来自 ' + t.origin.place : '独立对话',
        active: !!t.active
      })
    }
    return result.sort(
      (a, b) => Number(!!(b.active || b.waiting)) - Number(!!(a.active || a.waiting))
    )
  }
  function taskList(b, limit) {
    return (
      tasks(b)
        .slice(0, limit)
        .map(
          (t) => `<div class="ba-task fl">
      ${action('task ' + t.n, ic(t.active ? 'LoaderCircle' : t.waiting ? 'Clock3' : 'MessageSquare', 15, t.active ? 'blue spin' : t.waiting ? 'orange' : 'mut') + describe(t.title, t.place) + fill + `<small class="${t.active ? 'blue' : t.waiting ? 'orange' : ''}">${t.active ? '运行中' : t.waiting ? '待确认' : '打开'}</small>`, 'ba-cell')}
      ${t.active ? iconButton(t.invited ? 'inviteStopBot ' + t.n + ':' + t.invited : 'stop ' + t.n, 'Square', '停止执行', 12) : ic('ChevronRight', 13, 'mut')}
    </div>`
        )
        .join('') || '<p class="ba-empty">暂无会话</p>'
    )
  }
  function detail(b) {
    if (!b) return ''
    return `<section class="ba-detail">
      <div class="fl ba-detail-head">${avatar(b, 24)}<b>${esc(b.name)}</b><small>${esc(b.role)}</small>${fill}
        ${action('edit ' + b.id, ic('PenLine', 14) + '编辑', 'ba-soft')}
        ${b.disabled ? action('disable ' + b.id, '启用 Bot', 'contrast') : action('new ' + b.id, ic('MessageSquarePlus', 14) + '新建会话', 'ba-soft')}
      </div>
      <div class="ba-columns"><section><div class="fl ba-sub">${ic('ListChecks', 15)}会话与任务${fill}${action('tasks ' + b.id, '全部 ' + tasks(b).length + ic('ChevronRight', 12), 'ba-link')}</div>
        ${b.fault ? action('repair ' + b.id, ic('CircleAlert', 14) + '执行器连接中断' + fill + '重试', 'ba-warning') : ''}
        ${taskList(b, 3)}</section>
        <section><div class="fl ba-sub">${ic('Brain', 15)}记忆${fill}${action('memory ' + b.id, '全部 ' + b.notes.length + ic('ChevronRight', 12), 'ba-link', '查看 ' + b.name + ' 的记忆')}</div>
        ${
          b.notes
            .slice(0, 3)
            .map((n) =>
              action(
                'note ' + n.id,
                `<i class="pin purple"></i><span class="el">${esc(n.text)}</span>${fill}<small>${n.when}</small>`,
                'ba-note-preview',
                '修改记忆'
              )
            )
            .join('') || '<div class="ba-muted">在聊天中说「记住……」即可添加。</div>'
        }
        </section></div></section>`
  }
  function match() {
    const rows = filtered()
    return rows.includes(selected()) ? selected() : rows[0]
  }
  function refreshDetail() {
    const next = match()
    if (next) state().selected = next.id
    $('.ba-table').innerHTML = table()
    $('.ba-preview').innerHTML = detail(next)
  }
  function center() {
    const b = match(),
      online = list().filter((b) => !b.disabled).length
    if (b) state().selected = b.id
    return `<section class="ba-center">
      <header class="fl ba-bar">${action('back', ic('ArrowLeft', 15) + '返回会话', 'ba-link')}${ic('ChevronRight', 12, 'mut')}<span class="el">${esc(api.curr())}</span>${fill}
        ${iconButton('theme', data.theme === 'light' ? 'Sun' : 'Moon', '切换外观')}${iconButton('back', 'X', '关闭 Bot 管理')}</header>
      <div class="ba-scroll" data-scroll="bot-${api.host}"><div class="ba-wrap">
      <div class="ba-heading fl">${ic('Bot', 21)}<h1>Bots</h1><span class="chip">${online} 个已启用</span>${fill}
        ${state().entries.some((x) => (x.removed || x.disabled) && x.threads.length) ? action('past', ic('History', 14) + '历史会话', 'ba-link') : ''}
      <label class="ba-search fl">${ic('Search', 14)}<input id="ba-find" type="search" aria-label="搜索 Bot" placeholder="搜索名称、职责或模型" value="${esc(search)}"></label>
        ${action('filter', ic('ListFilter', 15) + (filter === 'all' ? '全部状态' : statuses[+filter]) + ic('ChevronDown', 12), 'ba-soft', '筛选状态')}
        ${action('create', ic('Plus', 15) + '新建 Bot', 'contrast')}</div>
      <div class="ba-table">${table()}</div><div class="ba-preview">${detail(b)}</div>
      </div></div></section>`
  }

  const sheet = (title, g, body, foot = '', cl = '') =>
    `<div class="ba-shade"><section role="dialog" aria-modal="true" aria-label="${esc(title)}" class="ba-sheet ${cl}"><header class="fl">${ic(g, 17)}<b>${esc(title)}</b>${fill}${iconButton('cancel', 'X', '关闭')}</header><div class="ba-form" data-scroll="bf-${layer?.type}-${picker}">${body}</div>${foot ? `<footer class="fl">${foot}</footer>` : ''}</section></div>`
  const field = (label, key, text = '', hint = '') =>
    `<label class="ba-field">${label}<input name="${key}" value="${esc(text)}" maxlength="38" placeholder="${hint}"></label>`
  const submit = (key, text, invalid = false) =>
    action('cancel', '取消', 'quiet') + action(key, text, 'contrast', '', invalid)
  const pill = (k, label, active) =>
    `<button type="button" aria-pressed="${active}" data-ba="${k}">${label}</button>`
  const editOption = (k, g, label, body) =>
    action(
      'pick ' + k,
      ic(g, 15, 'mut') +
        label +
        fill +
        `<span class="el">${esc(body)}</span>` +
        ic('ChevronRight', 14, 'mut'),
      'ba-option'
    )
  function editor() {
    const b = form
    const title = !b.id ? '新建 Bot' : '编辑 ' + b.name
    const [acct, model, level] = b.model
    const up = action('pick', ic('ArrowLeft', 14) + '返回编辑', 'ba-link')
    const finish = action('pick', '完成', 'contrast')
    if (picker === 'model') {
      return sheet(
        '默认模型',
        'Layers',
        `<div class="ba-models"><section><small>账户</small>${info.profiles.map((p, i) => action('account ' + i, api.acctIcon(i) + esc(accountName(i)) + fill + (i === acct ? ic('Check', 14) : ''), 'mi ' + (i === acct ? 'sel' : ''))).join('')}</section><section><small>模型</small>
        ${info.modelSet[acct].map((m, i) => action('modelIndex ' + i, esc(m) + fill + (i === model ? ic('Check', 14) : ''), 'mi ' + (i === model ? 'sel' : ''))).join('')}</section></div>
        <div class="ba-levels fl">推理等级${fill}<div class="ba-seg">${info.levels.map((v, i) => pill('level ' + i, v, i === level)).join('')}</div></div>
        <div class="fl ba-limits"><span class="chip green">${esc(info.quota[acct])}</span><span class="chip">${ic('Terminal', 13)}${api.cli(acct, model)}</span></div>`,
        up + fill + finish
      )
    }
    if (picker === 'skill' || picker === 'mcp') {
      const tools = picker === 'skill' ? skills : servers
      return sheet(
        picker === 'skill' ? '选择 SKILL' : '选择 MCP',
        picker === 'skill' ? 'Layers' : 'Cable',
        `<div class="ba-intro">已选 ${linked(b, picker).length} 项 · ${api.hostInfo[0]}</div>` +
          tools
            .map(
              (t, i) =>
                `<label class="ba-cap fl"><input type="checkbox" data-tool="${i}" ${linked(b, picker).includes(i) ? 'checked' : ''} ${blocked(picker, i) || !inScope(picker, i, b.id) ? 'disabled' : ''}>${t}${fill}<small>${!inScope(picker, i, b.id) ? '超出可用范围' : blocked(picker, i) ? (i === 3 ? '需重新连接' : '已停用') : picker === 'skill' ? ['/ui-review', '/image-optimize', '/reading-notes', '/preflight', '/document-sort'][i] : ['12 个工具', '6 个工具', '4 个工具', '4 个工具'][i]}</small></label>`
            )
            .join(''),
        up + fill + finish
      )
    }
    if (picker === 'avatar')
      return sheet(
        '选择头像',
        'Image',
        `<div class="ba-avatars fl">${avatars.map((face, i) => action('face ' + face, avatar({ avatar: face }, 42), b.avatar === face && !b.custom ? 'sel' : '', '头像 ' + (i + 1))).join('')}</div><label class="ba-upload fl">${ic('Upload', 15)}上传头像 <small>PNG / JPG / WebP · 256 KB 以内</small><input type="file" accept="image/png,image/jpeg,image/webp" id="ba-file" hidden></label>`,
        up + fill + finish
      )
    const advanced = picker === 'prompt'
    return sheet(
      advanced ? '角色与指令' : title,
      advanced ? 'FilePenLine' : 'Bot',
      (advanced
        ? ''
        : `<div class="fl ba-basics">${action('pick avatar', avatar(b, 49) + `<i>${ic('Pencil', 11)}</i>`, 'ba-avatar', '更换头像')}${field('名称', 'name', b.name, '给 Bot 起个名字')}${field('职责', 'role', b.role, '可选')}</div>`) +
        `<div class="ba-edit-title fl"><label for="ba-instructions">角色与指令</label>${fill}<small>Markdown</small>${advanced ? '' : iconButton('pick prompt', 'Maximize', '展开指令', 14)}</div>
      <textarea id="ba-instructions" name="instructions" placeholder="描述它擅长的工作和应该遵守的规则…" maxlength="8000">${esc(b.instructions)}</textarea>` +
        (advanced
          ? ''
          : `<div class="ba-edits">${editOption('model', 'Layers', '默认模型', modelInfo(b))}
       ${editOption(
         'skill',
         'Layers',
         'SKILL',
         linked(b, 'skill')
           .map((i) => skills[i])
           .join('、') || '未配置'
       )}
       ${editOption(
         'mcp',
         'Cable',
         'MCP',
         linked(b, 'mcp')
           .map((i) => servers[i])
           .join('、') || '未配置'
       )}
       <div class="ba-permit fl">${ic('ShieldCheck', 15, 'mut')}执行权限${fill}<div class="ba-seg">${roles.map((r, i) => pill('permit ' + i, r, i === b.permit)).join('')}</div></div>
       </div>`),
      advanced
        ? up + fill + finish
        : `<small>${b.id ? '配置用于下一次执行' : '仅需名称与角色指令'}</small>${fill}` +
            submit('save', b.id ? '保存修改' : '创建 Bot'),
      'ba-editor' + (advanced ? ' ba-prompt' : '')
    )
  }
  function snapshotGroups(origin) {
    return origin.notes.length
      ? [
          ...origin.groups,
          { id: 'notes', name: '交接时的项目记忆', g: 'FolderOpen', lines: origin.notes }
        ]
      : origin.groups
  }
  function threadData(n) {
    const thread = state().threads[n]
    const sources = sessionRow(n)?.sources || []
    const records = [
      ...api.seedMessages(n),
      ...(thread?.sample || []).map((t, i) => [i % 2 ? find(thread.owner).name : '你', t]),
      ...sources.flatMap((s) => s.records),
      ...api.sent(n).flatMap((text, i) => invites.rows(n, i, text))
    ]
    const files = new Set([
      ...(!api.host && n === 0
        ? ['Home.tsx', 'home.css', 'journal.ts', 'iceland-red-house.jpg']
        : []),
      ...sources.flatMap((s) => s.files)
    ])
    const groups = [
      {
        id: 'messages',
        name: '对话消息',
        g: 'MessageSquare',
        lines: records.filter(([by]) => by !== '工具').map(([by, t]) => `${by}　${t}`)
      },
      { id: 'files', name: '文件引用', g: 'Files', lines: [...files] },
      {
        id: 'tools',
        name: '工具调用与输出',
        g: 'SquareTerminal',
        lines: records.filter(([by]) => by === '工具').map(([, t]) => t)
      }
    ]
    if (thread?.origin) {
      for (const source of snapshotGroups(thread.origin)) {
        const target = groups.find((t) => t.id === source.id)
        if (target) target.lines.unshift(...source.lines)
        else groups.push(source)
      }
    }
    return groups
  }
  function included(b, n) {
    return [b?.notes || [], state().projectNotes[projectFor(n)?.id] || [], threadData(n)]
  }
  function startMemory(b) {
    layer = { type: 'memory', id: b.id, dm: isPrivate(api.session) && current() === b && !manager }
    focus = '.ba-memory'
  }
  function editNote(id) {
    const entry = find(layer.id).notes.find((m) => m.id === id)
    if (!entry) return
    layer.undo = null
    layer.editing = { ...entry }
    focus = '#ba-fact'
  }
  function forgetNote(id) {
    const notes = find(layer.id).notes
    const index = notes.findIndex((m) => m.id === id)
    if (index === -1) return
    layer.undo = { index, entry: notes.splice(index, 1)[0] }
    focus = '[data-ba="undoForget"]'
  }
  function memoryRow(m) {
    const source = `<span class="el">${esc(m.source)}</span><span>·</span><span>${esc(m.when)}</span>`
    if (layer.editing?.id === m.id) {
      return `<div class="ba-memory-row ba-write">
        <textarea id="ba-fact" name="fact" rows="2" maxlength="500" aria-label="修改记忆">${esc(layer.editing.text)}</textarea>
        <div class="fl ba-meta">${source}${fill}${action('undoEdit', '取消', 'quiet')}${action('saveNote', '保存', 'contrast', '保存修改', !layer.editing.text.trim())}</div>
      </div>`
    }
    const controls = layer.editing
      ? ''
      : `<div class="fl ba-note-actions">${iconButton('modify ' + m.id, 'Pencil', '修改记忆', 14)}${iconButton('forget ' + m.id, 'Trash2', '忘记这条记忆', 14)}</div>`
    return `<div class="ba-memory-row"><p>${esc(m.text)}</p><div class="fl ba-meta">${ic('MessageSquare', 12)}${source}${fill}${controls}</div></div>`
  }
  function memory(b) {
    const rows = b.notes.map(memoryRow)
    if (layer.undo) {
      rows.splice(
        layer.undo.index,
        0,
        `<div class="ba-memory-row ba-forgotten fl" role="status">${ic('Check', 14, 'green')}已忘记这条记忆${fill}${action('undoForget', '撤销', 'ba-link', '撤销忘记')}</div>`
      )
    }
    const empty = `<div class="ba-no-memory">${ic('Brain', 22, 'purple')}<b>还没有记忆</b><span>试着在聊天中说「记住，我喜欢简短的回复」</span></div>`
    return `<div class="ba-shade ba-memory-shade ${layer.dm ? 'ba-floating' : ''}"><section class="ba-sheet ba-memory" role="dialog" aria-modal="true" aria-labelledby="ba-memory-title" tabindex="-1">
      <header class="fl">${avatar(b, 24)}<b class="el" id="ba-memory-title">${esc(b.name)} 的记忆</b><small>${b.notes.length} 条</small>${fill}${iconButton('closeMemory', 'X', '关闭记忆')}</header>
      <div class="ba-notes" data-scroll="memory-${api.host}-${b.id}">${rows.join('') || empty}</div>
      <footer class="fl">${ic('LockKeyhole', 13)}<span class="el">仅 ${esc(b.name)} 可用</span></footer>
    </section></div>`
  }

  const isPrivate = (n) => n === -2 || !!state().threads[n]
  const locationOf = (n) => [projectFor(n)?.name, tree(n)?.name].filter(Boolean).join(' / ')
  const isRunning = (n) =>
    !!state().threads[n]?.active || (!api.host && n === 0 && !api.stopped && !invites.applied(n))
  const limit = (permit, bot) =>
    permit === 1 || bot.permit === 1 ? 1 : permit === 0 || bot.permit === 0 ? 0 : 2
  function select(n) {
    if (['switch', 'capacity'].includes(layer?.type)) layer = null
    const bot = assigned(n)
    if (state().threads[n] && bot) bot.threads = [n, ...bot.threads.filter((id) => id !== n)]
    api.apply(state().config[n] || (bot ? [...bot.model, bot.permit] : [...api.defaultModel(), 0]))
  }
  function rememberModel() {
    state().config[api.session] = api.config()
  }
  function startHandoff() {
    if (projectFor(api.session)) layer = { type: 'handoff' }
  }
  function candidateList() {
    return (
      list()
        .filter((b) => !b.disabled)
        .map((b) =>
          action(
            'target ' + b.id,
            avatar(b, 26) +
              describe(b.name, b.role) +
              fill +
              (b.fault ? indicator(b) : '<small>' + esc(modelTitle(b)) + '</small>') +
              ic('ChevronRight', 13, 'mut'),
            'mi'
          )
        )
        .join('') || action('create', ic('Plus', 15) + '新建 Bot', 'mi')
    )
  }
  function transferList() {
    return sheet(
      '交给 Bot 处理',
      'ArrowUpRight',
      `
      <div class="ba-route fl">${ic('PanelsTopLeft', 17, 'sub')}${describe(nameOf(api.session), locationOf(api.session))}</div>
      <div class="ba-intro">选择接收会话的 Bot，确认后转到它的聊天。</div>
      ${candidateList()}`,
      '',
      'ba-recipient'
    )
  }
  function recordCounts(groups) {
    const count = (id) => groups.find((c) => c.id === id)?.lines.length || 0
    return (
      [
        ['messages', '条消息'],
        ['files', '个文件'],
        ['tools', '次工具调用']
      ]
        .filter(([id]) => count(id) > 0)
        .map(([id, label]) => count(id) + ' ' + label)
        .join(' · ') || '暂无记录'
    )
  }
  function handoffPreview(b) {
    const n = api.session,
      [own, shared, context] = included(b, n)
    const permit = limit(api.config()[3], b)
    return sheet(
      '交给 ' + b.name + ' 处理',
      'ArrowUpRight',
      `
      <div class="ba-handoff fl">${ic('PanelsTopLeft', 23, 'sub')}${describe(nameOf(n), projectFor(n)?.name || '项目会话')}${fill}${ic('ArrowRight', 18, 'mut')}${fill}${avatar(b, 32)}${describe(b.name, 'Bot 聊天')}</div>
      <div class="ba-transfer fl">${ic('Layers', 15)}目标模型${fill}<small class="el">${esc(modelInfo(b))}</small></div>
      <div class="ba-transfer fl">${ic('History', 15)}带入记录${fill}<small>${recordCounts(context)}</small></div>
      <div class="ba-transfer fl">${ic('BookOpen', 15)}记忆${fill}<small>${own.length} 条 Bot 记忆 · ${shared.length} 条项目记忆</small></div>
      <div class="ba-transfer fl">${ic('ShieldCheck', 15)}执行权限${fill}<small>${roles[permit]} · ${linked(b, 'skill').length} SKILL · ${linked(b, 'mcp').length} MCP</small></div>
      <p class="ba-muted">${isRunning(n) ? '当前任务会停止。' : ''}将相关记录带到 ${esc(b.name)} 的新聊天。原会话和草稿留在项目内，后续消息各自保存。</p>`,
      action('handoff', ic('ArrowLeft', 14) + '重新选择', 'ba-link') +
        fill +
        submit('take ' + b.id, '转到 Bot 聊天')
    )
  }
  function handoff(b) {
    const n = api.session,
      s = state()
    if (!projectFor(n) || !b || b.disabled || b.fault) return
    const [, project, groups] = included(b, n)
    const permit = limit(api.config()[3], b)
    const origin = {
      n,
      right: api.panelOpen,
      title: nameOf(n),
      place: locationOf(n),
      notes: project.map((m) => m.text),
      groups: groups.filter((g) => g.lines.length)
    }
    if (isRunning(n)) stop(n)
    invites.choose()
    const id = makeThread(b, origin)
    s.config[id][3] = permit
    s.handoffs[n] = id
    layer = null
    api.open(id)
  }

  const memoryRequest = /^(?:请)?(?:记住|记一下)[：:，,\s]*/u
  const privateDetail = /密码|密钥|验证码|私钥|口令|api[ _-]?key|password|access[ _-]?token/iu
  function onSend(n, text) {
    if (invites.recipient(n)) return invites.submit(n, api.sent(n).length)
    const row = state().threads[n]
    const index = api.sent(n).length
    const [acct, modelId] =
      n === api.session ? api.config() : state().config[n] || api.defaultModel()
    if (budget(n, acct, modelId).percent <= 12) (state().compacted ??= {})[n] = index
    if (row && row.empty) {
      row.title = text.trim().slice(0, 32)
      row.empty = false
    }
    if (row && memoryRequest.test(text.trim())) {
      const preference = text.trim().replace(memoryRequest, '')
      const bot = assigned(n)
      if (
        preference.length >= 2 &&
        preference.length <= 160 &&
        !privateDetail.test(preference) &&
        !bot.notes.some((m) => m.text === preference)
      ) {
        const id = 'm' + state().next++
        const source =
          memoryRequest.test(row.title) || privateDetail.test(row.title) ? '独立聊天' : row.title
        bot.notes.unshift(note(id, preference, source, '刚刚'))
        ;(row.preferences ??= {})[index] = id
      }
    }
    if (n === api.session) rememberModel()
  }
  const menuFor = (b) => {
    const item = (k, g, label, cl = '') => action(k + ' ' + b.id, ic(g, 15) + label, 'mi ' + cl)
    const rule = '<div class="menu-rule"></div>'
    return `<div class="pop ba-pop ba-menu" role="menu">${board === 'mobile-actions' ? `<div class="fl ba-mobile-title">${avatar(b, 22)}<b>${esc(b.name)}</b>${fill}${indicator(b)}</div>` : ''}${b.disabled ? '' : item('new', 'MessageSquarePlus', '新建会话')}${item('edit', 'PenLine', '编辑 Bot')}${current() === b && isPrivate(api.session) && !manager ? '' : item('memory', 'Brain', '查看记忆')}${item('copy', 'Copy', '复制 Bot')}${item('usage', 'ChartNoAxesColumn', '查看用量')}${rule}${running(b).length ? item('stopBot', 'Square', '停止执行', 'orange') : ''}${item('disable', 'Power', b.disabled ? '启用 Bot' : '停用 Bot')}${item('delete', 'Trash2', '删除 Bot', 'red')}</div>`
  }
  function popup() {
    if (!layer) return ''
    const b = find(layer.id)
    if (!b && !['edit', 'filter', 'past', 'switch', 'capacity', 'handoff'].includes(layer.type)) {
      layer = null
      return ''
    }
    switch (layer.type) {
      case 'filter':
        return `<div class="pop ba-pop ba-filter">${['全部状态', ...statuses].map((s, i) => action('filterSet ' + (i ? i - 1 : 'all'), s + fill + ((i === 0 ? filter === 'all' : filter === String(i - 1)) ? ic('Check', 14) : ''), 'mi')).join('')}</div>`
      case 'menu':
        return menuFor(b)
      case 'hover':
        return `<div class="pop ba-pop ba-hover"><div class="fl">${avatar(b, 26)}${describe(b.name, b.role)}${fill}${indicator(b)}</div>
        <small>${esc(modelInfo(b))}</small>${taskList(b, 2)}<div class="ba-hover-tools fl">${action('new ' + b.id, '新建会话', 'ba-soft')}${fill}${iconButton('tasks ' + b.id, 'History', '会话与任务')}${iconButton('edit ' + b.id, 'PenLine', '编辑 Bot')}</div></div>`
      case 'edit':
        return editor()
      case 'memory':
        return memory(b)
      case 'conversations':
        return dmHistory(b)
      case 'tasks':
        return sheet(
          b.name + ' 的会话',
          'ListChecks',
          taskList(b, 30),
          action('new ' + b.id, ic('Plus', 14) + '新建会话', 'contrast', '', b.disabled)
        )
      case 'switch':
        return invites.menu()
      case 'capacity':
        return composerInfo(true)
      case 'handoff':
        return transferList()
      case 'candidate':
        return handoffPreview(b)
      case 'repair':
        return sheet(
          '执行器连接中断',
          'CircleAlert',
          `<div class="fl">${avatar(b, 32)}${describe(b.name, api.hostInfo[0] + ' · ' + api.cli(...b.model))}</div><p class="ba-muted">重试只在预览中模拟连接，不会执行原任务。</p>`,
          submit('retry ' + b.id, '重新连接')
        )
      case 'disable':
      case 'delete': {
        const remove = layer.type === 'delete'
        return sheet(
          remove ? '删除 Bot' : '停用 Bot',
          remove ? 'Trash2' : 'Power',
          `<div class="fl">${avatar(b, 32)}${describe(b.name, b.role)}</div>
          <p class="ba-muted">${running(b).length ? '将停止正在执行的任务。' : ''}${remove ? '删除配置和 Bot 私有记忆。历史会话保留在归档中，项目记忆保持不变。' : '从侧栏隐藏，保留配置与记忆，可在管理列表重新启用。'}</p>`,
          action('cancel', '取消', 'quiet') +
            action(
              'confirm ' + b.id,
              remove ? '确认删除' : '确认停用',
              remove ? 'ba-danger' : 'contrast'
            )
        )
      }
      case 'past':
        return sheet(
          '历史会话',
          'History',
          state()
            .entries.filter((v) => v.removed || v.disabled)
            .flatMap((x) =>
              x.threads.map((n) =>
                action(
                  'task ' + n,
                  describe(nameOf(n), x.name) + fill + ic('ChevronRight', 14),
                  'ba-option'
                )
              )
            )
            .join('') || '<div class="ba-empty">暂无归档会话</div>'
        )
    }
    return ''
  }

  function budget(n, acct, modelId, invited) {
    const family = info.family(acct, modelId)
    const chosen = info.modelSet[acct][modelId]
    const max =
      [
        [128, 96, 128],
        [200, 200, 128],
        [256, 128]
      ][family][info.modelSet[family].indexOf(chosen)] ?? 128
    const compact = state().compacted?.[n]
    const messages = api.sent(n).length
    const conversation = state().threads[n]
    const sample = !api.host && n === 0
    let used = conversation?.empty
      ? 2
      : conversation?.origin
        ? 44
        : conversation?.sample
          ? 16
          : sample
            ? 36
            : api.seedMessages(n).length
              ? 12
              : 2
    if (sample && board === 'context-low') used = max - 10
    if (compact != null) used = 24
    used += Math.max(0, messages - (compact ?? 0)) * 2
    if (invited) used = invites.sharedSize(n)
    const left = Math.max(0, max - used)
    return {
      max,
      left,
      percent: Math.round((left * 100) / max),
      compact: !invited && compact != null,
      project: sample
    }
  }
  function composerInfo(detail = false) {
    const n = api.session,
      bot = current()
    if (isPrivate(n) && bot) {
      if (bot.disabled || bot.removed) return ''
      return action(
        'memory ' + bot.id,
        ic('Brain', 16) + '<span>记忆</span>',
        'ba-memory-entry',
        '查看 ' + bot.name + ' 的记忆'
      )
    }
    const invited = invites.recipient()
    const [acct, modelId] = invited?.model || api.config()
    const usage = budget(n, acct, modelId, invited)
    const model = info.modelSet[acct][modelId]
    return contextUsage(
      api,
      { ...usage, model: invited ? invited.name + ' · ' + model : model, showTip: tipVisible },
      detail
    )
  }
  function preferenceLine(id) {
    const b = current()
    if (!b || b.disabled || b.removed || !id) return ''
    const saved = b.notes.find((m) => m.id === id)
    if (!saved) return `<div class="ba-dm-foot fl">${ic('Check', 13)}已忘记这条记忆</div>`
    const expanded = state().expanded === id
    return `<div class="ba-dm-foot fl">
      ${action('peek ' + id, ic('Check', 13, 'green') + '已记住偏好' + ic(expanded ? 'ChevronUp' : 'ChevronDown', 12), 'ba-link')}
      ${action('undoFact ' + id, '撤销', 'ba-link', '撤销这条记忆')}
    </div>${expanded ? `<div class="ba-saved-info fl"><span>${esc(saved.text)}</span>${fill}${action('fixFact ' + id, ic('Pencil', 13) + '修改', 'ba-link')}</div>` : ''}`
  }
  function receipt(n, i) {
    const step =
      state().compacted?.[n] === i
        ? `<div class="ba-auto-summary fl">${ic('Layers', 14)}已自动整理较早的对话，原文保留</div>`
        : ''
    return step + preferenceLine(state().threads[n]?.preferences?.[i])
  }
  function dmHistory(b) {
    const entries = b.threads.map((id) => {
      const row = state().threads[id],
        active = id === api.session
      const mark = row.origin ? 'ArrowUpRight' : row.active ? 'LoaderCircle' : 'MessageSquare'
      return action(
        'task ' + id,
        ic(mark, 15, row.active ? 'blue spin' : 'mut') +
          describe(
            row.title,
            row.origin
              ? '来自 ' + row.origin.place
              : row.active
                ? '运行中'
                : row.empty
                  ? '新对话'
                  : '独立聊天'
          ) +
          fill +
          (active ? ic('Check', 15, 'blue') : ''),
        'mi ' + (active ? 'sel' : ''),
        row.title
      )
    })
    return `<div class="pop ba-pop ba-dm-history" role="menu"><div class="ba-intro fl">${avatar(b, 18)}<b class="el">${esc(b.name)}</b> 的聊天${fill}<small>${entries.length}</small></div><div class="ba-dm-history-rows">${entries.join('')}</div><div class="menu-rule"></div>${action('new ' + b.id, ic('Plus', 15) + '新对话', 'mi')}</div>`
  }
  function dmHeader() {
    const b = current(),
      thread = state().threads[api.session]
    if (!thread || !b) return ''
    const locked = b.removed || b.disabled
    return `<div class="ba-dm-head fl">${avatar(b, 38)}<div class="ba-dm-id"><div class="fl"><b class="el">${esc(b.name)}</b>${locked ? '<small>已归档</small>' : indicator(b)}</div><small class="el">${esc(b.role || '个人助手')}</small></div>${fill}
      ${
        locked
          ? ''
          : action(
              'conversations ' + b.id,
              ic('History', 15) + '<span>历史</span>',
              'ba-dm-action',
              '查看此 Bot 的聊天'
            ) +
            action(
              'new ' + b.id,
              ic('MessageSquarePlus', 15) + '<span>新对话</span>',
              'ba-dm-action',
              '新建独立对话'
            ) +
            iconButton('menu ' + b.id, 'Ellipsis', '更多 Bot 操作', 17)
      }
    </div>`
  }
  const prompts = {
    atlas: [
      ['BookOpen', '整理阅读笔记', '请按主题整理这些阅读笔记，并列出还需核实的观点。'],
      ['Search', '对比资料来源', '请对比以下资料，分别列出一致和有争议的结论。'],
      ['ListChecks', '规划研究步骤', '请把这个研究方向拆成可以逐项验证的问题。']
    ],
    pixel: [
      ['Layers', '评审界面布局', '帮我检查这张界面的信息层级、留白和对齐。'],
      ['Image', '设计一套配色', '为我的界面设计一套深浅模式都清晰的配色方案。'],
      ['ListChecks', '整理组件规范', '请把这组组件整理成可复用的设计规范，标出尺寸和交互状态。']
    ],
    forge: [
      ['SquareTerminal', '分析构建日志', '请检查下面的构建日志，找出首个失败原因。'],
      ['FileDiff', '评估变更风险', '请评估下面的改动对现有功能的影响。'],
      ['ListChecks', '整理发布清单', '帮我整理一份发布前的检查清单。']
    ]
  }
  function starters(b) {
    return (
      prompts[b.avatar] || [
        ['Lightbulb', '了解能力', '你可以帮我完成哪些工作？'],
        ['ListChecks', '拆解任务', '请把以下任务拆解成可执行的步骤。']
      ]
    )
  }
  function dmWelcome(b) {
    return `<div class="ba-welcome"><div class="ba-prompt-title">试试让 ${esc(b.name)} 帮你</div>${starters(
      b
    )
      .map(([g, title], i) =>
        action(
          'starter ' + i,
          ic(g, 16, 'mut') + esc(title) + fill + ic('ArrowUpRight', 14, 'mut'),
          'ba-starter'
        )
      )
      .join('')}</div>`
  }
  const swatches = [
    ['blue', '运行中'],
    ['purple', '排队中'],
    ['green', '已完成'],
    ['orange', '待确认'],
    ['red', '失败']
  ]
  function palette(b, thread, archived) {
    const author = (time) =>
      `<div class="author fl">${avatar(b, 23)}<b>${esc(b.name)}</b><small>${time}</small></div>`
    const theme = data.theme === 'light'
    return `<div class="ba-dm-transcript">
      <div class="question">${esc(thread.sample[0])}</div>
      ${author('10:42')}
      <p>${esc(thread.sample[1])}</p>
      <div class="ba-palette">
        <div class="fl ba-palette-title"><b>任务状态</b>${fill}<div class="ba-seg" aria-label="切换工作台外观">${pill('appearance dark', ic('Moon', 13) + '深色', !theme)}${pill('appearance light', ic('Sun', 13) + '浅色', theme)}</div></div>
        <div class="ba-swatches">${swatches.map(([tone, label]) => `<div class="ba-swatch"><div class="ba-ink ${tone}"></div><div class="fl"><i class="pin ${tone}"></i>${label}</div><code data-tone="${tone}"></code></div>`).join('')}</div>
      </div>
      <div class="question">${esc(thread.sample[2])}</div>
      ${author('10:45')}
      <p>${esc(thread.sample[3])}</p>
      ${archived ? '' : preferenceLine(thread.savedFact)}
    </div>`
  }
  function chat() {
    const n = api.session,
      thread = state().threads[n]
    if (!thread) return ''
    const b = find(thread.owner),
      origin = thread.origin,
      archived = b.removed || b.disabled
    if (!origin && !thread.sample) {
      if (archived) return '<div class="ba-empty">此对话已归档，仅可查看。</div>'
      return thread.empty ? dmWelcome(b) : ''
    }
    if (thread.sample) {
      if (thread.palette) return palette(b, thread, archived)
      return `<div class="question">${esc(thread.sample[0])}</div><div class="author fl">${avatar(b, 22)}<b>${esc(b.name)}</b></div><p>${esc(thread.sample[1])}</p>${thread.active ? `<div class="ba-inline fl">${ic('LoaderCircle', 13, 'blue spin')}任务进行中${action('stop ' + n, '停止', 'ba-link')}</div>` : ''}`
    }
    const source = sessionRow(origin.n)
    const available =
      source && !source.archived && !tree(origin.n)?.archived && projectFor(origin.n)
    const messages = origin.groups.find((g) => g.id === 'messages')?.lines || []
    const last = messages.findLast((m) => m.startsWith('你　'))
    return `<div class="ba-from fl">${ic('PanelsTopLeft', 18, 'sub')}${describe(origin.title, origin.place)}${fill}${available ? action('source ' + origin.n, '返回项目会话' + ic('ArrowUpRight', 13), 'ba-link') : '<small>已归档</small>'}</div>
    <div class="ba-copy-label fl">${ic('CornerDownRight', 15, 'mut')}${origin.groups.length ? '已自动带入 ' + recordCounts(origin.groups) : '已关联项目会话'}</div>
    ${last ? `<div class="ba-last">原会话最后一条请求</div><div class="question">${esc(last.slice(2))}</div>` : ''}
    <div class="ba-inline fl">${ic('CircleCheck', 14, 'green')}已交给 ${esc(b.name)} · 后续消息保存在此聊天</div>`
  }
  function banner() {
    const n = api.session,
      s = state()
    if (!projectFor(n)) return ''
    const id = s.handoffs[n],
      thread = s.threads[id]
    if (!thread) return ''
    return `<div class="ba-inline fl">${ic('ArrowUpRight', 14)}已交给 ${esc(find(thread.owner).name)}${action('task ' + id, '打开 Bot 聊天', 'ba-link')}</div>`
  }

  function position(el) {
    const r = main.getBoundingClientRect(),
      scale = main.offsetWidth / r.width
    const rect = layer.anchor || { left: 250, top: 161, bottom: 195, right: 461 }
    if (board === 'mobile-actions' && layer.type === 'menu') return
    let left = rect.left,
      top = rect.bottom + 5
    if (layer.type === 'conversations') {
      const button = $('.ba-dm-head [data-ba^="conversations "]')
      const pos = anchor(button) || rect
      left = pos.right - el.offsetWidth
      top = pos.bottom + 6
    }
    if (layer.type === 'menu' && layer.right) {
      left = rect.right - el.offsetWidth
    }
    if (layer.type === 'hover') {
      left = rect.right - 3
      top = rect.top
    }
    if (layer.type === 'switch') {
      const box = anchor($('.composer')) || rect
      left = box.left
      top = box.top - el.offsetHeight - 8
    }
    if (top + el.offsetHeight > main.offsetHeight - 8) top = rect.top - el.offsetHeight - 6
    if (layer.pointer) {
      left = (layer.pointer.x - r.left) * scale
      top = (layer.pointer.y - r.top) * scale
    }
    el.style.left = Math.max(8, Math.min(left, root.clientWidth - el.offsetWidth - 10)) + 'px'
    el.style.top = Math.max(8, Math.min(top, main.offsetHeight - el.offsetHeight - 9)) + 'px'
  }
  function anchor(el) {
    if (!el) return null
    const r = main.getBoundingClientRect(),
      a = el.getBoundingClientRect(),
      z = main.offsetWidth / r.width
    return {
      top: (a.top - r.top) * z,
      bottom: (a.bottom - r.top) * z,
      left: (a.left - r.left) * z,
      right: (a.right - r.left) * z
    }
  }
  function after() {
    invites.after()
    const swatches = $('.ba-swatches')
    if (swatches) {
      const tokens = getComputedStyle(main)
      for (const swatch of swatches.querySelectorAll('[data-tone]')) {
        swatch.textContent = tokens
          .getPropertyValue('--' + swatch.dataset.tone)
          .trim()
          .toUpperCase()
      }
    }
    const box = $('.ba-pop')
    if (box) position(box)
    if (layer?.type === 'memory' && layer.dm) {
      const sheet = $('.ba-memory'),
        compose = anchor($('.composer'))
      if (sheet && compose) {
        sheet.style.setProperty(
          '--memory-left',
          Math.min(compose.left, main.clientWidth - sheet.offsetWidth - 12) + 'px'
        )
        sheet.style.setProperty('--memory-bottom', main.clientHeight - compose.top + 8 + 'px')
      }
    }
    if (focus) {
      const input = $(focus)
      if (input) {
        input.focus({ preventScroll: true })
        if (input.closest('.ba-memory-row'))
          input.closest('.ba-memory-row').scrollIntoView({ block: 'nearest' })
        if (input.tagName === 'INPUT') input.select()
        if (input.id === 'draft') {
          const cursor = layer?.at?.end ?? input.value.length
          input.setSelectionRange(cursor, cursor)
        }
      }
      focus = ''
    }
  }
  function startEdit(b, duplicate = false) {
    form = b
      ? { ...b, model: b.model.slice(), skill: b.skill.slice(), mcp: b.mcp.slice() }
      : {
          name: '',
          role: '',
          instructions: '',
          model: api.defaultModel().slice(),
          avatar: 'mint',
          permit: 0,
          skill: [],
          mcp: []
        }
    if (duplicate) {
      delete form.id
      delete form.usage
      form.name = b.name + ' 副本'
      form.disabled = false
      form.fault = false
    }
    picker = ''
    layer = { type: 'edit', id: form.id }
    focus = '.ba-field input'
  }
  function saveForm() {
    const name = form.name.trim()
    if (!name || !form.instructions.trim()) return toast('请填写名称和角色指令')
    if (list().some((x) => x.id !== form.id && x.name === name))
      return toast('当前主机已有同名 Bot')
    form.name = name
    if (form.id) Object.assign(find(form.id), form)
    else {
      form.id = 'b' + state().next++
      form.threads = []
      form.notes = []
      state().entries.push(form)
    }
    state().selected = form.id
    search = ''
    filter = 'all'
    layer = null
    toast('已保存 ' + form.name)
  }
  function stop(n) {
    if (n === 0) api.stop()
    if (state().threads[n]) state().threads[n].active = false
  }
  function makeThread(b, origin) {
    const s = state(),
      n = -100 - s.next++
    b.threads.unshift(n)
    s.threads[n] = {
      owner: b.id,
      title: origin ? b.name + ' · ' + origin.title : b.name + ' · 新对话',
      empty: !origin,
      origin
    }
    s.config[n] = [...b.model, b.permit]
    return n
  }
  function openThread(b, fresh) {
    if (b.disabled || b.removed) return
    if (b.fault) {
      layer = { type: 'repair', id: b.id }
      return
    }
    let n = b.threads[0]
    if (fresh || n === undefined) n = makeThread(b)
    layer = null
    api.open(n)
  }
  function preset() {
    if (data.pendingHandoff && board === 'workbench') {
      delete data.pendingHandoff
      startHandoff()
    }
    if (initial) return
    initial = true
    const b = list().find((v) => v.id === 'b1') || selected()
    if (!b) return
    if (['edit-bot', 'bot-model', 'bot-tools', 'create-bot'].includes(board)) {
      startEdit(board === 'create-bot' ? null : b)
      if (board === 'bot-model') picker = 'model'
      if (board === 'bot-tools') picker = 'skill'
    }
    if (board === 'bot-memory') startMemory(b)
    if (board === 'context-detail' || board === 'context-organized') {
      if (board === 'context-organized') {
        ;(state().compacted ??= {})[api.session] = api.sent(api.session).length
        api.append('继续核对小屏效果，保留小屋和标题的位置。')
      }
      layer = { type: 'capacity' }
    }
    if (board === 'bot-menu')
      layer = { type: 'menu', id: b.id, anchor: { left: 205, top: 170, right: 233, bottom: 197 } }
    if (board === 'bot-tasks') layer = { type: 'tasks', id: b.id }
    const target = list().find((t) => t.id === 'b2' && !t.disabled) || b
    if (board === 'bot-handoff') layer = { type: 'candidate', id: target.id }
    if (board === 'bot-transfer') startHandoff()
    invites.preset(b)
    if (board === 'bot-inbox') handoff(target)
    if (board === 'bot-chat' || board.startsWith('bot-chat-')) {
      openThread(b, board === 'bot-chat-new')
      if (board === 'bot-chat-history') layer = { type: 'conversations', id: b.id }
      if (board.startsWith('bot-chat-memory')) {
        startMemory(b)
        if (board === 'bot-chat-memory-edit' && b.notes.length) editNote(b.notes[0].id)
        if (board === 'bot-chat-memory-forget' && b.notes.length) {
          forgetNote(b.notes[1]?.id || b.notes[0].id)
          focus = '.ba-memory'
        }
      }
      if (board === 'bot-chat-save') state().expanded = state().threads[api.session]?.savedFact
    }
    if (board === 'bot-delete') layer = { type: 'delete', id: find('b3')?.id || b.id }
  }

  function close() {
    if (picker && layer?.type === 'edit') picker = ''
    else if (layer?.type === 'capacity') {
      layer = null
      focus = '[data-ba="capacity"]'
    } else if (layer?.editing) {
      focus = '[data-ba="modify ' + layer.editing.id + '"]'
      layer.editing = null
    } else if (layer?.type === 'memory') {
      focus = '[data-ba="memory ' + layer.id + '"]'
      layer = null
    } else layer = null
  }
  function dispatch(k, el) {
    const [op, arg] = k.split(' '),
      b = find(arg),
      v = +arg,
      n = api.session
    const s = state()
    clearTimeout(hoverTimer)
    clearTimeout(hideTimer)
    api.clear()
    if (op.startsWith('invite') || ['switch', 'join', 'leave'].includes(op)) {
      invites.handle(op, arg)
      render()
      return
    }
    switch (op) {
      case 'capacity':
        layer = { type: 'capacity' }
        focus = '.cu-dialog [data-ba="cancel"]'
        break
      case 'cancel':
        close()
        break
      case 'back':
        layer = null
        return api.go('workbench')
      case 'conversations':
        layer =
          layer?.type === 'conversations'
            ? null
            : { type: 'conversations', id: arg, anchor: anchor(el) }
        break
      case 'starter':
        api.suggest(starters(current())[v][2])
        focus = '#draft'
        break
      case 'peek':
        s.expanded = s.expanded === arg ? null : arg
        break
      case 'fixFact':
        startMemory(current())
        editNote(arg)
        break
      case 'undoFact':
        current().notes = current().notes.filter((m) => m.id !== arg)
        s.expanded = null
        break
      case 'appearance':
        data.theme = arg
        break
      case 'theme':
        data.theme = data.theme === 'light' ? 'dark' : 'light'
        break
      case 'reset':
        search = ''
        filter = 'all'
        order = ''
        break
      case 'sort':
        up = arg === order && !up
        order = arg
        break
      case 'filter':
        layer = layer?.type === 'filter' ? null : { type: 'filter', anchor: anchor(el) }
        break
      case 'filterSet':
        filter = arg
        layer = null
        break
      case 'select':
        s.selected = arg
        layer = null
        break
      case 'menu':
        layer = { type: 'menu', id: arg, right: true, anchor: anchor(el) }
        break
      case 'create':
        startEdit()
        break
      case 'edit':
      case 'copy':
        startEdit(b, op === 'copy')
        break
      case 'model':
      case 'skill':
      case 'mcp':
        startEdit(b)
        picker = op
        break
      case 'pick':
        picker = arg || ''
        break
      case 'face':
        form.avatar = arg
        delete form.custom
        picker = ''
        break
      case 'account':
        form.model[0] = v
        form.model[1] = 0
        break
      case 'modelIndex':
        form.model[1] = v
        break
      case 'level':
        form.model[2] = v
        break
      case 'permit':
        form.permit = v
        break
      case 'save':
        saveForm()
        break
      case 'new':
      case 'chat':
        openThread(b, op === 'new')
        break
      case 'usage':
        if (!stats(b)?.total) return toast('近 7 天暂无用量记录')
        layer = null
        s.selected = arg
        return api.usage(b.usage)
      case 'past':
        layer = { type: 'past' }
        break
      case 'status': {
        const st = status(b)
        if (st === 0) openThread(b)
        if (st === 1) {
          if (running(b).length === 1 && !invites.running(b).length) {
            layer = null
            api.open(running(b)[0])
          } else layer = { type: 'tasks', id: arg }
        }
        if (st === 2) {
          layer = null
          api.open(-2)
        }
        if (st === 3) layer = { type: 'repair', id: arg }
        if (st === 4) {
          b.disabled = false
          layer = null
          toast('已启用 ' + b.name)
        }
        break
      }
      case 'tasks':
      case 'repair':
      case 'delete':
        layer = { type: op, id: arg }
        break
      case 'task':
        layer = null
        api.open(v)
        break
      case 'stop':
        stop(v)
        toast('已停止当前任务')
        break
      case 'stopBot':
        if (running(b).length > 1) layer = { type: 'tasks', id: arg }
        else {
          b.threads.filter((n) => state().threads[n]?.active).forEach(stop)
          invites.running(b).forEach((n) => invites.stop(n, b.id))
          layer = null
          toast('已停止任务')
        }
        break
      case 'retry':
        b.fault = false
        layer = null
        toast('已模拟恢复连接')
        break
      case 'disable':
        if (b.disabled) {
          b.disabled = false
          layer = null
          toast('已启用 ' + b.name)
        } else layer = { type: 'disable', id: arg }
        break
      case 'confirm':
        b.threads.filter((n) => state().threads[n]?.active).forEach(stop)
        invites.running(b).forEach((n) => invites.stop(n, b.id))
        for (const value of Object.values(s.invites || {})) if (value.to === b.id) delete value.to
        if (b.id === 'b2' && !api.host && !data.approval) data.approval = '已取消'
        b.disabled = true
        if (layer.type === 'delete') {
          b.removed = true
          b.notes = []
          b.instructions = ''
          b.skill = []
          b.mcp = []
          delete b.custom
        }
        layer = null
        toast(b.removed ? '已删除 Bot，历史对话仍可查看' : '已停用 Bot')
        break
      case 'closeMemory':
        layer.editing = null
        close()
        break
      case 'memory':
        startMemory(b)
        break
      case 'note':
        startMemory(selected())
        editNote(arg)
        break
      case 'modify':
        editNote(arg)
        break
      case 'undoEdit':
        close()
        break
      case 'forget':
        forgetNote(arg)
        break
      case 'undoForget': {
        const { index, entry } = layer.undo
        find(layer.id).notes.splice(index, 0, entry)
        layer.undo = null
        focus = '[data-ba="forget ' + entry.id + '"]'
        break
      }
      case 'saveNote': {
        const { id, text } = layer.editing
        const notes = find(layer.id).notes
        if (!text.trim()) return
        if (privateDetail.test(text)) return toast('请移除敏感信息后再保存')
        if (notes.some((m) => m.id !== id && m.text === text.trim())) return toast('这条记忆已存在')
        const entry = notes.find((m) => m.id === id)
        if (entry && entry.text !== text.trim()) {
          entry.text = text.trim()
          entry.when = '刚刚修改'
        }
        close()
        break
      }
      case 'handoff':
        startHandoff()
        break
      case 'target':
        layer = { type: b.fault ? 'repair' : 'candidate', id: arg }
        break
      case 'take':
        handoff(b)
        break
      case 'source':
        layer = null
        api.backToSource(v, state().threads[n]?.origin?.right)
        break
    }
    render()
  }
  root.addEventListener(
    'click',
    (e) => {
      const t = e.target,
        hit = t.closest('[data-ba]')
      if (hit) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (Date.now() > ignore) dispatch(hit.dataset.ba, hit)
        return
      }
      if (t.classList.contains('ba-shade')) {
        e.stopImmediatePropagation()
        close()
        render()
        return
      }
      if (layer && t.closest('.ba-sheet,.ba-pop')) return
      if (layer) {
        clearTimeout(hideTimer)
        layer = null
        $('.ba-pop')?.remove()
      }
      const row = t.closest('.ba-row')
      if (row) dispatch('select ' + row.dataset.agent, row)
    },
    true
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (invites.keydown(e)) {
        e.stopImmediatePropagation()
        return
      }
      if (!layer) return
      if (e.key === 'Tab' && $('.ba-shade')) {
        const all = [
          ...main.querySelectorAll(
            '.ba-shade :is(button,input,textarea,select):not([hidden]):not([disabled])'
          )
        ]
        if (
          all.length &&
          (!all.includes(document.activeElement) ||
            document.activeElement === (e.shiftKey ? all[0] : all.at(-1)))
        ) {
          e.preventDefault()
          ;(e.shiftKey ? all.at(-1) : all[0]).focus()
        }
      }
      if (e.key === 'Escape' && !e.isComposing) {
        e.stopImmediatePropagation()
        e.preventDefault()
        close()
        render()
        return
      }
      if (
        !e.isComposing &&
        e.key === 'Enter' &&
        (e.metaKey || e.ctrlKey) &&
        (layer.editing || layer.type === 'edit')
      ) {
        e.preventDefault()
        e.stopImmediatePropagation()
        dispatch(layer.editing ? 'saveNote' : picker ? 'pick' : 'save')
      }
    },
    true
  )
  main.addEventListener('input', (e) => {
    const t = e.target
    invites.input(t)
    if (t.id === 'ba-find') {
      search = t.value
      refreshDetail()
    }
    if (t.id === 'ba-fact' && layer?.editing) {
      layer.editing.text = t.value
      $('[data-ba="saveNote"]').disabled = !t.value.trim()
    }
    if (form && ['name', 'role', 'instructions'].includes(t.name)) form[t.name] = t.value
  })
  main.addEventListener('change', (e) => {
    const t = e.target
    if (t.dataset.tool !== undefined) {
      const id = +t.dataset.tool
      form[picker] = t.checked ? [...form[picker], id] : form[picker].filter((v) => v !== id)
      render()
    }
    if (t.id === 'ba-file') {
      const f = t.files[0]
      if (!f) return
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 262144)
        return toast('请选择 256 KB 以内的 PNG、JPG 或 WebP 图片')
      const reader = new FileReader(),
        target = form
      reader.onload = () => {
        if (form === target && picker === 'avatar') {
          form.custom = reader.result
          picker = ''
          render()
        }
      }
      reader.readAsDataURL(f)
    }
  })

  const agentRow = (t) => t?.closest?.('.ba-rail,.ba-row')
  function menu(row, x, y) {
    clearTimeout(hoverTimer)
    clearTimeout(hideTimer)
    api.clear()
    layer = { type: 'menu', id: row.dataset.agent, pointer: { x, y } }
    render()
  }
  main.addEventListener('contextmenu', (e) => {
    const row = agentRow(e.target)
    if (!row) return
    e.preventDefault()
    if (Date.now() > ignore) menu(row, e.clientX, e.clientY)
  })
  main.addEventListener('pointerdown', (e) => {
    clearTimeout(hoverTimer)
    const row = agentRow(e.target)
    if (!row || (e.pointerType === 'mouse' && board !== 'mobile-actions')) return
    const x = e.clientX,
      y = e.clientY
    held = setTimeout(() => {
      ignore = Date.now() + 700
      menu(row, x, y)
    }, 480)
  })
  for (const name of ['pointermove', 'pointerup', 'pointercancel'])
    main.addEventListener(name, () => clearTimeout(held))
  main.addEventListener('mouseover', (e) => {
    if (board === 'mobile-actions') return
    const row = e.target.closest('.ba-rail')
    if (e.target.closest('.ba-hover')) clearTimeout(hideTimer)
    if (!row || dragged || row.contains(e.relatedTarget) || (layer && layer.type !== 'hover'))
      return
    clearTimeout(hoverTimer)
    hoverTimer = setTimeout(() => {
      if (!row.isConnected || dragged || (layer && layer.type !== 'hover')) return
      clearTimeout(hideTimer)
      layer = { type: 'hover', id: row.dataset.agent, anchor: anchor(row) }
      $('.ba-hover')?.remove()
      main.insertAdjacentHTML('beforeend', popup())
      after()
    }, 450)
  })
  main.addEventListener('mouseout', (e) => {
    const row = e.target.closest('.ba-rail,.ba-hover')
    if (!row || row.contains(e.relatedTarget)) return
    clearTimeout(hoverTimer)
    if (layer?.type === 'hover') {
      clearTimeout(hideTimer)
      hideTimer = setTimeout(() => {
        if (layer?.type === 'hover') {
          layer = null
          $('.ba-hover')?.remove()
        }
      }, 200)
    }
  })
  main.addEventListener('dragstart', (e) => {
    const row = agentRow(e.target)
    if (!row) return
    if (board === 'mobile-actions' || !row.draggable) {
      e.preventDefault()
      return
    }
    clearTimeout(hoverTimer)
    dragged = row.dataset.agent
    e.dataTransfer.setData('text/plain', dragged)
    e.dataTransfer.effectAllowed = 'move'
  })
  const unmark = () =>
    main.querySelectorAll('.ba-drop').forEach((row) => row.classList.remove('ba-drop'))
  main.addEventListener('dragover', (e) => {
    const row = agentRow(e.target)
    if (!dragged || !row?.draggable) return
    e.preventDefault()
    unmark()
    row.classList.add('ba-drop')
  })
  main.addEventListener('dragend', () => {
    dragged = ''
    unmark()
  })
  main.addEventListener('drop', (e) => {
    const row = agentRow(e.target)
    if (!dragged || !row?.draggable) return
    e.preventDefault()
    const a = state().entries,
      from = a.indexOf(find(dragged)),
      to = a.indexOf(find(row.dataset.agent))
    a.splice(to, 0, ...a.splice(from, 1))
    dragged = ''
    render()
  })
  return {
    manager,
    center,
    avatar,
    rail,
    composerInfo,
    receipt,
    dmHeader,
    chat,
    banner,
    persona,
    titleFor,
    select,
    onSend,
    preset,
    popup,
    after,
    assigned,
    list,
    linked,
    inScope,
    blocked,
    skills,
    servers,
    stop,
    isRunning,
    rememberModel,
    startHandoff,
    openThread,
    invites,
    create() {
      startEdit()
      render()
    },
    clear() {
      layer = null
      search = ''
      filter = 'all'
      order = ''
    }
  }
}

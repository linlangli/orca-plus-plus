function createWorkbenchActions(api) {
  const {
    main,
    data,
    board,
    esc,
    ic,
    btn,
    ib,
    fill,
    line,
    toast,
    render,
    workspace,
    remote,
    centerBots,
    accounts,
    acctIcon,
    accountInfo
  } = api
  const $ = (s) => main.querySelector(s)
  const all = (s) => [...main.querySelectorAll(s)]
  const state = (k = api.key) =>
    ((data.turns ??= {})[k] ??= { queue: [], refs: [], instructions: [] })
  const project = () => !!workspace.active() && !centerBots.assigned(api.session)
  const home = () => api.key === '0-0'
  const link = (k, t, i = '', style = 'nx-link') => btn('nx:' + k, (i ? ic(i, 14) : '') + t, style)
  const closeButton = () => ib('nx:close', 'X', '关闭', 15)
  const small = (icon, text, c = 'mut') =>
    `<div class="nx-inline fl ${c}">${ic(icon, 14)}${text}</div>`
  let modal = '',
    focus = '',
    alignEnd = false,
    initial = true,
    term = '',
    category = 0,
    cursor = 0,
    results = [],
    selected = 3,
    branch = null,
    projectId = '',
    choice = 'both',
    refIndex = 0,
    clip = null
  const goEnd = () => {
    alignEnd = true
  }
  function frame(title, icon, body, actions = '', cls = '') {
    return `<div class="nx-shade"><div role="dialog" aria-modal="true" aria-label="${title}" class="nx-dialog ${cls}">
      <div class="nx-heading fl">${ic(icon, 17, 'mut')}<b>${title}</b>${fill}${closeButton()}</div>
      ${body}${actions ? `<div class="nx-bottom fl">${actions}</div>` : ''}
      </div></div>`
  }
  function preset() {
    if (!initial) return
    initial = false
    if (['browser-control', 'browser-manual'].includes(board)) data.verification = true
    if (board === 'attention') api.pop('host')
    if (board === 'quick-search') modal = 'search'
    if (board === 'workbench' && data.pendingNotes) {
      projectId = data.pendingNotes
      delete data.pendingNotes
      modal = 'memory'
    }
    if (!home()) return
    const s = state()
    if (['task-failed', 'account-rescue', 'account-resumed'].includes(board)) {
      api.stopped = true
      s.issue = 'failure'
      if (board === 'account-rescue') modal = 'account'
      if (board === 'account-resumed') resume(3)
      goEnd()
    }
    if (
      [
        'undo-turn',
        'turn-restored',
        'edit-conflict',
        'conflict-resolved',
        'cite-selection'
      ].includes(board)
    ) {
      api.open('diff')
      if (board !== 'cite-selection') api.stopped = true
      if (['undo-turn', 'turn-restored', 'conflict-resolved'].includes(board)) remember(0, 0)
      if (board === 'undo-turn') {
        s.done = true
        modal = 'undo'
      }
      if (board === 'turn-restored') {
        s.restored = true
        s.done = true
      }
      if (board === 'edit-conflict') {
        s.issue = 'conflict'
        goEnd()
      }
      if (board === 'conflict-resolved') {
        s.resolution = 'both'
        s.done = true
        goEnd()
      }
    }
    if (board === 'fork-dialog' || board === 'forked-chat') {
      prepareFork(8)
      if (board === 'forked-chat') fork('封面 · 竖版方案')
    }
    if (board === 'queue-messages' || board === 'steer-task') {
      s.queue.push('把检查结果整理成一份简短的清单。')
      if (board === 'queue-messages') api.draft = '再看一下平板横屏下的标题位置。'
      else {
        s.instructions.push('先看 360 px 宽的屏幕，保留小屋的完整屋顶。')
        api.draft = '标题字号最小保留 32 px。'
      }
      goEnd()
    }
    if (board === 'cite-files') {
      api.open('files')
      s.refs.push({ name: 'Home.tsx' }, { name: 'home.css' })
      api.draft = '对照这两个文件，检查封面裁切规则。'
    }
    if (board === 'project-memory') {
      api.stopped = true
      s.done = true
      remember(0, 0)
      projectId = 'p0'
      modal = 'memory'
    }
  }
  function resume(i, kind = 'switch') {
    const s = state()
    if (kind === 'switch') api.change(i)
    delete s.issue
    s.recovery = kind
    s.done = true
    s.to = i
    remember(0, 0)
    goEnd()
  }
  function accountDialog() {
    const rows = accounts
      .map((a, i) => {
        const on = selected === i
        const model = esc(accountInfo.modelSet[i][0])
        const balance = i === 0 ? '连接超时' : a[5]
        const body =
          acctIcon(i) +
          `<span class="stack"><b>${a[0]}</b><small>${model} · ${esc(accountInfo.cli(i, 0))}</small></span>` +
          fill +
          `<span class="chip ${i ? a[6] : 'orange'}">${balance}</span><span class="nx-check">${on ? ic('Check', 15, 'blue') : ''}</span>`
        return i
          ? btn('nx:pick:' + i, body, 'mi nx-option ' + (on ? 'sel' : ''))
          : `<div class="mi fl nx-option">${body}</div>`
      })
      .join('')
    return frame(
      '切换账户并继续',
      'ArrowRightLeft',
      `<div class="nx-copy">${accounts[0][0]} 账户连续两次请求超时。已保存文件变更和执行记录。</div>
      <div class="nx-options">${rows}</div>
      ${small('ShieldCheck', '仅切换本会话，下一步从手机端检查继续。')}`,
      `<small class="mut">${esc(accountInfo.cli(selected, 0))} · ${esc(accountInfo.modelSet[selected][0])}</small>${fill}${link('close', '取消', '', 'quiet')}${link('resume', '切换并继续', 'ArrowRight', 'contrast')}`
    )
  }
  function progress() {
    const s = state()
    if (s.issue === 'failure')
      return `<div class="nx-report">
      <div class="nx-inline fl orange">${ic('CircleAlert', 15)}手机端检查中断<span class="mut">· ${accounts[0][0]} 账户请求超时</span>${fill}${link('error', s.log ? '收起' : '详情', s.log ? 'ChevronUp' : 'ChevronDown')}</div>
      ${s.log ? '<pre>browser_resize   390 × 844\nRequest timed out after 30s · 2 attempts</pre>' : ''}
      <div class="fl nx-tools">${link('retry', '重试此步', 'RotateCw', 'quiet')}${link('continue', '从断点继续', 'ArrowRight')}${link('account', '切换账户', 'ArrowRightLeft')}</div></div>`
    if (s.issue === 'conflict')
      return `<div class="nx-report">
      ${small('CircleAlert', '两个会话改到了 home.css 的同一行', 'orange')}
      <div class="nx-copy">已重新读取文件，仍有 1 处需要确认。写入已暂停。</div>
      <div class="fl nx-tools">${link('review', '查看冲突', 'FileDiff', 'quiet')}${link('other', '优化图片加载', 'ArrowUpRight')}</div></div>`
    if (s.restored) return small('ArchiveRestore', '本轮文件变更已撤销 · 你的修改已保留')
    if (!s.done && (!s.instructions.length || api.stopped)) return null
    const recovery =
      s.recovery === 'switch'
        ? `${accounts[0][0]} 连接超时 · 已切换至 ${accounts[s.to][0]} · ${esc(accountInfo.modelSet[s.to][0])}`
        : s.recovery === 'retry'
          ? '已重新执行失败步骤'
          : s.recovery === 'continue'
            ? '已从上次断点恢复 · 跳过已完成的构建'
            : ''
    return `${recovery ? small('ArrowRightLeft', recovery, 'blue') : ''}
     ${s.resolution ? small('CheckCheck', '已协调 home.css · ' + choices[s.resolution][0], 'green') : ''}
     ${instructions(s)}
     ${s.done ? small('CircleCheck', '手机端检查通过 · 标题和小屋没有重叠', 'green') + memoryLink() : small('LoaderCircle', '继续检查小屏布局', 'blue')}`
  }
  const restored = () => home() && state().restored
  function undoRow() {
    return `<div class="nx-undo fl">${restored() ? ic('CheckCheck', 14, 'green') + '已撤销本轮修改' + fill + link('redo', '重新应用', 'RotateCw') : link('review', '查看变更', 'FileDiff') + fill + link('undo', '撤销本轮', 'ArchiveRestore')}</div>`
  }
  function undoDialog() {
    const s = state()
    return frame(
      '撤销本轮修改',
      'ArchiveRestore',
      `<div class="nx-copy">只撤销本轮由 Agent 写入的改动。你的后续编辑和其他会话的修改会保留。</div>
      <div class="nx-lines">
       <div class="fl">${ic('FileCode2', 15, 'blue')}Home.tsx ${fill}<small class="green">+24</small><small class="red">−11</small></div>
       <div class="fl">${ic('Braces', 15, 'purple')}home.css ${fill}<small class="green">+18</small><small class="red">−5</small></div></div>
       ${small('ShieldCheck', s.resolution ? '保留其他会话的图片加载规则' : '保留你调整的相册间距 · home.css:68', 'green')}`,
      link('review', '查看变更', 'FileDiff') +
        fill +
        link('close', '取消', '', 'quiet') +
        link('restore', '确认撤销', '', 'contrast')
    )
  }
  const choices = {
    both: ['合并两处', '保留焦点，沿用图片加载变量', 'object-position: var(--focus, 71% 66%);'],
    local: ['使用本会话', '以小屋为固定裁切焦点', 'object-position: 71% 66%;'],
    other: ['保留另一会话', '沿用原有焦点变量', 'object-position: var(--focus);']
  }
  const snippet = (n, text, tone = '') =>
    `<div class="snippet"><div class="${tone}"><span>${n}</span>${text}</div></div>`
  function alternateDiff() {
    if (!home()) return ''
    const s = state()
    if (s.restored)
      return `<div class="diffbody nx-diff"><div class="diffintro fl">${ic('ArchiveRestore', 15)}已撤销 2 个文件的修改${fill}${link('redo', '重新应用', 'RotateCw')}</div>
      <div class="nx-file fl">${ic('Braces', 15, 'purple')}home.css${fill}<small>你的修改 · 已保留</small></div>${snippet(68, '  gap: 20px;', 'ins')}</div>`
    if (s.hideReview || (!s.resolution && s.issue !== 'conflict')) return ''
    const resolved = s.resolution
    return `<div class="diffbody nx-diff" data-scroll="nx-diff"><div class="diffintro fl">${ic(resolved ? 'CircleCheck' : 'CircleAlert', 15, resolved ? 'green' : 'orange')}${resolved ? '已协调变更' : '工作树冲突'}${fill}web/portfolio</div>
      <div class="nx-file fl">${ic('Braces', 15, 'purple')}src/styles/home.css${fill}<small>第 45 行</small></div>
      <div class="nx-file-caption fl">当前会话${fill}<span class="mut">冰岛摄影集首页</span></div>${snippet(45, choices.local[2])}
      <div class="nx-file-caption fl">另一会话${fill}${link('other', '优化图片加载', 'ArrowUpRight')}</div>${snippet(45, choices.other[2])}
      ${line}
      <div class="nx-file-caption fl">${ic('RefreshCcw', 14, 'mut')}已重新读取最新版本${fill}<small class="${resolved ? 'green' : 'orange'}">${resolved ? '已解决' : '1 处重叠'}</small></div>
      ${
        resolved
          ? ''
          : Object.entries(choices)
              .map(([k, [name, hint]]) =>
                btn(
                  'nx:choose:' + k,
                  `<span class="nx-radio ${k === choice ? 'nx-on' : ''}"></span><b>${name}</b><small>${hint}</small>`,
                  'mi nx-choice'
                )
              )
              .join('')
      }
      <div class="nx-file-caption fl">${resolved ? choices[resolved][0] : '合并预览'}</div>${snippet(45, choices[resolved || choice][2], 'ins')}
      <div class="fl nx-commit">${resolved ? small('CheckCheck', '已写入 · 检查通过', 'green') + fill + link('normal', '全部变更', 'FileDiff') : link('later', '稍后处理') + fill + link('resolve', '应用并继续', 'Check', 'contrast')}</div></div>`
  }

  const filters = ['全部', '项目', '会话', 'Bot', '文件', '历史记录']
  const symbols = ['', 'FolderOpen', 'MessageSquare', 'Bot', 'FileCode2', 'History']
  const files = () =>
    [
      ['Home.tsx', 'home.css', 'journal.ts', 'iceland-red-house.jpg', 'package.json'],
      ['Workspace.tsx', 'Workspace.css', 'package.json'],
      ['ArchiveFilters.tsx', 'ArchiveFilters.css', 'package.json']
    ][api.host]
  const bots = () => data.botCenter[api.host]
  function searchRows() {
    const found = [],
      items = workspace.available()
    const q = term.trim().toLowerCase()
    function add(type, name, context, open, icon) {
      if (category && category !== type) return
      const label = String(name)
      if (q && ![label, context, filters[type]].join(' ').toLowerCase().includes(q)) return
      found.push({ type, label, context, open, icon })
    }
    const primary = items.find((x) => x.id === 'p0')
    const sessions = items.filter((x) => x.n != null)
    for (const item of sessions) {
      const tree = items.find((x) => x.id === item.parent)
      add(2, item.name, tree.name, () => workspace.choose(item.id))
    }
    for (const p of items.filter((x) => x.id.startsWith('p'))) {
      add(1, p.name, p.path, () => {
        p.closed = false
        const tree = items.find((t) => t.parent === p.id)
        if (tree) workspace.choose(tree.id)
      })
    }
    for (const b of bots().entries.filter((b) => !b.disabled && !b.removed)) {
      add(
        3,
        b.name,
        b.description || b.role || '独立聊天',
        () => centerBots.openThread(b),
        centerBots.avatar(b, 20)
      )
    }
    if (primary)
      for (const file of files()) {
        add(4, file, primary.name, () => {
          if (sessions.some((x) => x.n === 0)) workspace.choose('s0')
          api.open(['Home.tsx', 'home.css'].includes(file) ? 'diff' : 'files')
          focus = file
        })
      }
    for (const [idx, name] of api.names().slice(2).entries()) {
      add(2, name, 'Chats', () => api.jump(idx + 2))
    }
    for (const v of sessions) {
      const rows = workspace.snapshot(v).records
      rows.forEach(([who, text], i) => {
        if (who !== '工具' && text)
          add(5, text, v.name, () => {
            workspace.choose(v.id)
            focus = 'record:' + i
          })
      })
    }
    const score = (x) => (x.label.toLowerCase().includes(q) ? 0 : 1)
    found.sort((a, b) => score(a) - score(b))
    results =
      !category && !q
        ? [2, 1, 3, 4, 5, 2, 4]
            .map((t) => {
              const i = found.findIndex((x) => x.type === t)
              return i === -1 ? null : found.splice(i, 1)[0]
            })
            .filter(Boolean)
        : found
    cursor = Math.max(0, Math.min(cursor, results.length - 1))
    return (
      results
        .map(({ type, label, context, icon }, i) =>
          btn(
            'nx:result:' + i,
            (icon || ic(symbols[type], 16, type === 4 ? 'purple' : type === 2 ? 'blue' : 'mut')) +
              `<span class="el">${esc(label)}</span><small class="el">${esc(context)}</small>${fill}<small>${filters[type]}</small>`,
            'mi nx-result ' + (cursor === i ? 'sel' : '')
          )
        )
        .join('') ||
      `<div class="nx-empty">${ic('Search', 19, 'mut')}没有匹配结果，试试其他关键词</div>`
    )
  }
  function searchDialog() {
    return `<div class="nx-shade"><div role="dialog" aria-modal="true" aria-label="全局搜索" class="nx-dialog nx-search">
      <div class="nx-search-input fl">${ic('Search', 18, 'mut')}<input type="search" id="nx-find" placeholder="查找项目、会话、Bot、文件或历史记录" value="${esc(term)}" autocomplete="off" aria-label="搜索当前主机"/>${link('close', 'esc', '', 'nx-key')}</div>
      <div class="nx-filters fl">${filters.map((t, i) => link('category:' + i, t, '', i === category ? 'nx-selected' : '')).join('')}</div>
      <div class="nx-results">${searchRows()}</div>
      <div class="nx-foot fl">${ic(api.host === 1 ? 'Laptop' : 'Monitor', 14)}${api.hosts[api.host][0]}${fill}<kbd>↑</kbd><kbd>↓</kbd>选择 <kbd>↵</kbd>打开</div>
    </div></div>`
  }
  function prepareFork(i) {
    branch = workspace.snapshot(workspace.active())
    branch.records = branch.records.slice(0, i + 1)
    branch.summary = branch.records.at(-1)?.[1] || ''
    branch.files = branch.records.some((r) => r[0] === '工具') ? branch.files : []
    modal = 'fork'
  }
  function fork(title) {
    workspace.fork(branch, title || branch.title + ' · 分叉')
    modal = ''
    focus = 'draft'
    goEnd()
  }
  function forkDialog() {
    const count = branch.records.filter((r) => r[0] !== '工具').length
    return frame(
      '从这条消息分叉',
      'CornerDownRight',
      `
      <div class="nx-copy">新标签页会继承截至此处的上下文。两个会话共用工作树，后续对话各自独立。</div>
      <div class="nx-quote"><small>${esc(branch.title)} · ${count} 条消息</small><div>${esc(branch.summary)}</div></div>
      <label class="nx-title">会话名称<input id="nx-title" maxlength="48" value="${esc(board === 'fork-dialog' ? '封面 · 竖版方案' : branch.title + ' · 分叉')}"></label>`,
      ic('PanelsTopLeft', 14, 'mut') +
        `<small class="el">${esc(workspace.currentTree().name)}</small>` +
        fill +
        link('close', '取消', '', 'quiet') +
        link('fork', '在新标签页继续', 'Plus', 'contrast')
    )
  }
  function branchButtons() {
    if (!project() || !$('.inner') || (api.key === '1-0' && board.startsWith('browser-'))) return
    const records = workspace.snapshot(workspace.active()).records
    let from = 0
    for (const el of all(
      '.messages .question,.messages .inner > p,.messages .ws-record,.messages .pi-output p,.messages .rx-update p'
    )) {
      const raw = el.textContent.replace(/\s/g, '')
      const index = records.findIndex(
        ([by, t], i) => i >= from && by !== '工具' && raw.includes(t.replace(/\s/g, ''))
      )
      if (index === -1) continue
      from = index + 1
      el.dataset.record = index
      el.classList.add('nx-anchor')
      el.insertAdjacentHTML(
        'beforeend',
        ib('nx:branch:' + index, 'CornerDownRight', '从这里分叉', 14, 'nx-fork')
      )
    }
  }
  function remember(i, n) {
    const db = data.projectTrees?.[i]?.items || []
    const session = db.find((v) => v.n === n)
    const id = db.find((t) => t.id === session?.parent)?.parent
    const notes = data.botCenter?.[i]?.projectNotes
    if (!id || !notes || id !== 'p0') return
    const entries = (notes[id] ??= [])
    const text = [
      '小屏封面需要同时保留屋顶和左下角标题。',
      '工作台改动完成后运行 pnpm check。',
      '年份和地点筛选需要支持组合查询。'
    ][i]
    if (!entries.some((x) => x.text === text))
      entries.unshift({ id: 'nx-' + i, text, source: session.name, when: '刚刚', session: n })
  }
  function memoryLink() {
    return link('memory', '已更新项目记忆', 'BookOpen', 'nx-link nx-note')
  }
  function memoryDialog() {
    const items = workspace.available()
    const p = items.find((x) => x.id === projectId)
    const notes = bots().projectNotes[projectId] || []
    const basics =
      projectId === 'p0'
        ? [
            [
              '技术栈',
              ['React · TypeScript · Vite', 'Electron · TypeScript', 'React · TypeScript'][
                api.host
              ],
              'package.json'
            ],
            [
              '常用命令',
              ['pnpm dev  ·  pnpm build', 'pnpm check', 'pnpm test archive'][api.host],
              '终端记录'
            ]
          ]
        : []
    return frame(
      '项目记忆',
      'BookOpen',
      `<div class="nx-caption fl">${ic('FolderOpen', 15)}${esc(p?.name || '')}${fill}${ic('Sparkles', 14, 'blue')}自动整理</div>
      <div class="nx-memory">${basics.map(([type, text, src]) => `<div><div class="fl"><small>${type}</small>${fill}<small>${src}</small></div>${text}</div>`).join('')}
      ${
        notes
          .map((x, i) => {
            const source = items.find(
              (v) => v.n != null && (v.n === x.session || v.name === x.source)
            )
            return `<div><div class="fl"><small>${i || !x.when ? '项目约定' : '最近决策'}</small>${fill}${source ? link('source:' + source.n, esc(x.source), 'ArrowUpRight') : `<small>${esc(x.source)}</small>`}</div>${esc(x.text)}</div>`
          })
          .join('') || '<div class="nx-empty">尚无项目约定</div>'
      }</div>`,
      ic('ShieldCheck', 14, 'mut') +
        '仅在这个项目内自动使用' +
        fill +
        link('close', '知道了', '', 'quiet')
    )
  }

  function references() {
    const refs = state().refs
    if (!refs.length) return ''
    return `<div class="nx-refs fl">${refs.map(({ name, text }, i) => `<span class="nx-ref fl" title="${esc(text || name)}">${ic(text ? 'Braces' : 'File', 14, text ? 'purple' : 'blue')}${text ? btn('nx:inspect:' + i, esc(name), 'el', '查看引用的代码') : `<span class="el">${esc(name)}</span>`}${ib('nx:remove:' + i, 'X', '移除引用', 12)}</span>`).join('')}</div>`
  }
  function attach(name, text) {
    const s = state()
    if (!s.refs.some((x) => x.name === name && x.text === text)) s.refs.push({ name, text })
    focus = 'draft'
    render()
  }
  function applyReferences() {
    const s = state()
    if (!s.refs.length) return
    api.draft = s.refs.map((x) => '@' + x.name).join(' ') + ' ' + api.draft.trim()
    s.refs = []
  }
  function showClip(lines) {
    const block = lines[0]?.closest('.snippet')
    if (!block) return
    const first = lines[0].firstElementChild.textContent,
      last = lines.at(-1).firstElementChild.textContent
    const file = block.previousElementSibling?.textContent.includes('Home.tsx')
      ? 'Home.tsx'
      : 'home.css'
    clip = {
      name: file + ' · L' + first + (first !== last ? '–' + last : ''),
      text: lines.map((el) => el.lastChild.textContent).join('\n')
    }
    for (const l of lines) l.classList.add('nx-highlight')
    const a = lines[0].getBoundingClientRect(),
      r = main.getBoundingClientRect()
    main.insertAdjacentHTML(
      'beforeend',
      link('quote', '引用所选代码', 'CornerDownRight', 'quiet nx-quote-action')
    )
    const control = $('.nx-quote-action')
    control.style.top = Math.max(48, a.top - r.top - 33) + 'px'
    control.style.left = Math.max(0, a.right - r.left - control.offsetWidth - 18) + 'px'
  }
  function clearClip() {
    $('.nx-quote-action')?.remove()
    all('.nx-highlight').forEach((el) => el.classList.remove('nx-highlight'))
  }
  const canQueue = () => project() && !centerBots.invites.recipient() && api.running()
  function queue() {
    const s = state()
    const editing = s.edit !== undefined
    if (!s.queue.length && !editing) return ''
    return `<div class="nx-queue"><div class="fl">${ic('Clock3', 14)}${editing ? '编辑排队消息' : '排队中 · ' + s.queue.length}${fill}
      ${editing ? link('cancelEdit', '取消编辑') : api.running() ? '<small>当前任务结束后依次发送</small>' : link('next', '继续队列', 'ArrowRight')}</div>
      ${s.queue
        .map(
          (
            t,
            i
          ) => `<div class="fl nx-qrow"><small>${i + 1}</small><span class="el">${esc(t)}</span>${fill}
       ${editing ? '' : (canQueue() ? link('now:' + i, '立即补充', 'CornerDownRight') : '') + ib('nx:edit:' + i, 'Pencil', '编辑排队消息', 13) + ib('nx:drop:' + i, 'X', '移出队列', 14)}</div>`
        )
        .join('')}</div>`
  }
  function updateSend() {
    const send = $('.composeactions .send')
    const draft = api.draft.trim()
    const editing = state().edit !== undefined
    $('.nx-steer')?.remove()
    if (!send || (!canQueue() && !editing) || !draft) return
    send.title = editing ? '保存排队消息' : '加入队列 · Enter'
    send.setAttribute('aria-label', send.title)
    if (editing) {
      send.innerHTML = ic('Check', 16)
      return
    }
    send.innerHTML = ic('Clock3', 17)
    const bar = $('.composeactions')
    bar
      .closest('.composer')
      .insertAdjacentHTML(
        'afterbegin',
        `<div class="fl nx-steer"><small>${ic('Clock3', 13)} Enter 排队</small>${fill}${btn('nx:steer', ic('CornerDownRight', 13) + '立即补充 <kbd>⌘ ↵</kbd>', 'nx-link', '补充到当前任务，不打断执行')}</div>`
      )
  }
  let timer
  function advance(key) {
    const s = state(key)
    const [i, n] = key.split('-').map(Number)
    if (!s.queue.length || s.edit !== undefined || remote.live(i, n) || data.remote?.lost?.[i])
      return
    const idx = api.messages(key).push(s.queue.shift()) - 1
    remote.begin(i, n, idx)
    if (api.key === key) goEnd()
  }
  function runSeed() {
    if (!home() || api.stopped || remote.live(0, 0)) return
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      if (api.stopped) return
      api.stopped = true
      state('0-0').done = true
      remember(0, 0)
      advance('0-0')
      if (home()) goEnd()
      if (document.activeElement?.id === 'draft') focus = 'draft'
      render()
    }, 8500)
  }
  function completed(j) {
    const k = j.host + '-' + j.n
    remember(j.host, j.n)
    advance(k)
    if (!remote.live(j.host, j.n)) {
      j.unread = true
      if (k === api.key)
        setTimeout(() => {
          if (j.unread && api.key === k) {
            j.unread = false
            all('.nx-notification').forEach((el) => el.remove())
          }
        }, 4500)
    }
  }
  function instructions(s) {
    return s.instructions
      .map(
        (t) =>
          `<div class="nx-instruction fl">${ic('CornerDownRight', 14, 'blue')}<span>${esc(t)}</span>${fill}<small class="green">${ic('CheckCheck', 13)}已采纳</small></div>`
      )
      .join('')
  }
  function afterMessage(i) {
    const j = data.remote?.jobs?.[api.host + ':' + api.session + ':' + i]
    if (!j) return ''
    return (
      (j.instructions ? instructions(j) : '') +
      (project() &&
      j.state === 'done' &&
      workspace.currentTree()?.parent === 'p0' &&
      i === api.messages().length - 1
        ? memoryLink()
        : '')
    )
  }
  function steer(text) {
    const job = remote.live(api.host, api.session) || state()
    ;(job.instructions ??= []).push(text)
    runSeed()
    goEnd()
    focus = 'draft'
  }
  function beforeSend() {
    const s = state()
    if (data.verification && api.key === '1-0' && api.draft.trim()) {
      toast('先完成本人验证，草稿已保留')
      return true
    }
    if (s.issue && api.draft.trim()) {
      act(s.issue === 'conflict' ? 'review' : 'account')
      return true
    }
    if (s.edit !== undefined && !api.draft.trim()) {
      toast('消息不能为空，也可以取消编辑')
      return true
    }
    if (!api.draft.trim()) return false
    if (s.edit !== undefined) {
      applyReferences()
      s.queue[s.edit] = api.draft.trim()
      finishEdit()
      render()
      return true
    }
    if (!canQueue()) return false
    applyReferences()
    s.queue.push(api.draft.trim())
    api.draft = ''
    runSeed()
    focus = 'draft'
    goEnd()
    render()
    return true
  }
  function finishEdit() {
    const s = state()
    api.draft = s.previous
    delete s.previous
    delete s.edit
    focus = 'draft'
  }
  function act(k, arg) {
    const s = state(),
      n = Number(arg)
    if (
      remote.paused() &&
      [
        'now',
        'steer',
        'retry',
        'continue',
        'resume',
        'resolve',
        'restore',
        'redo',
        'next'
      ].includes(k)
    )
      return toast('主机离线，恢复连接后继续')
    modal = ''
    switch (k) {
      case 'search':
        modal = 'search'
        term = ''
        cursor = category = 0
        break
      case 'result':
        results[n]?.open()
        break
      case 'category':
        modal = 'search'
        category = n
        cursor = 0
        break
      case 'error':
        s.log = !s.log
        goEnd()
        break
      case 'account':
        modal = 'account'
        break
      case 'pick':
        selected = n
        modal = 'account'
        break
      case 'resume':
        resume(selected)
        break
      case 'retry':
      case 'continue':
        resume(api.account, k)
        break
      case 'review':
        api.open('diff')
        break
      case 'undo':
        modal = 'undo'
        break
      case 'restore':
        s.restored = true
        api.stopped = true
        delete s.issue
        api.open('diff')
        break
      case 'redo':
        s.restored = false
        api.open('diff')
        break
      case 'choose':
        choice = arg
        break
      case 'resolve':
        s.resolution = choice
        delete s.issue
        s.done = true
        remember(0, 0)
        goEnd()
        break
      case 'normal':
        s.hideReview = true
        break
      case 'later':
        api.open('preview')
        break
      case 'other':
        workspace.choose('s1')
        break
      case 'source':
        workspace.choose('s' + n)
        break
      case 'branch':
        prepareFork(n)
        break
      case 'fork':
        fork($('#nx-title')?.value.trim())
        break
      case 'memory':
        projectId = arg || workspace.currentTree()?.parent
        modal = 'memory'
        break
      case 'quote':
        if (clip) return attach(clip.name, clip.text)
        break
      case 'inspect':
        refIndex = n
        modal = 'reference'
        break
      case 'remove':
        s.refs.splice(n, 1)
        focus = 'draft'
        break
      case 'drop':
        s.queue.splice(n, 1)
        break
      case 'cancelEdit':
        finishEdit()
        break
      case 'edit':
        s.edit = n
        s.previous = api.draft
        api.draft = s.queue[n]
        focus = 'draft'
        break
      case 'next':
        advance(api.key)
        break
      case 'now':
        steer(s.queue.splice(n, 1)[0])
        break
      case 'steer':
        if (api.draft.trim() && canQueue()) {
          applyReferences()
          steer(api.draft.trim())
          api.draft = ''
        }
        break
    }
    render()
  }
  function after() {
    if (api.secondary || remote.manager || centerBots.manager) return
    branchButtons()
    updateSend()
    $('.middle')?.insertAdjacentHTML('beforeend', remote.banner())
    for (const row of all('.filesview button.mi')) {
      const file = row.textContent.trim().replace(/M$/, '').trim()
      if (!file.includes('.')) continue
      row.dataset.file = file
      row.draggable = true
      row.title = '拖入消息框引用 ' + file
    }
    if (modal)
      main.insertAdjacentHTML(
        'beforeend',
        {
          reference: () => {
            const ref = state().refs[refIndex]
            return frame(
              '引用的代码',
              'Braces',
              `<div class="nx-quote"><small>${esc(ref.name)}</small><pre>${esc(ref.text)}</pre></div>`,
              link('remove:' + refIndex, '移除引用', 'X') +
                fill +
                link('close', '返回草稿', '', 'quiet')
            )
          },
          account: accountDialog,
          undo: undoDialog,
          memory: memoryDialog,
          fork: forkDialog,
          search: searchDialog
        }[modal]()
      )
    for (const el of main.children) {
      if (!el.classList.contains('nx-shade')) el.inert = !!modal
    }
    if (modal === 'search') {
      const input = $('#nx-find')
      input.focus()
      input.setSelectionRange(term.length, term.length)
    }
    if (alignEnd && $('.messages')) {
      $('.messages').scrollTop = $('.messages').scrollHeight
      alignEnd = false
    }
    if (modal === 'fork') $('#nx-title')?.select()
    if (focus === 'draft') $('#draft')?.focus()
    else if (focus) {
      const match = focus.startsWith('record:')
        ? $('.nx-anchor[data-record="' + focus.split(':')[1] + '"]')
        : all('.diffheader,.filesview button').find((x) => x.textContent.includes(focus))
      if (match) {
        match.scrollIntoView({ block: 'center' })
        match.classList.add('nx-flash')
      }
    }
    focus = ''
    if (board === 'cite-selection' && !clip && api.panel === 'diff') {
      const lines = all('.diffbody .snippet:last-child > div').slice(6, 10)
      if (lines.length) showClip(lines)
    }
  }

  if (!api.secondary) {
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.isComposing || remote.manager || centerBots.manager) return
        const cmd = e.metaKey || e.ctrlKey
        const key = e.key
        let action = ''
        if (modal && key === 'Tab') {
          const els = all('.nx-dialog input,.nx-dialog button:not(:disabled)')
          if (els.length) {
            e.preventDefault()
            const i = els.indexOf(document.activeElement)
            els[(i + (e.shiftKey ? -1 : 1) + els.length) % els.length].focus()
          }
          return
        }
        if (cmd && key.toLowerCase() === 'k') {
          api.pop('')
          action = 'search'
        } else if (modal && key === 'Escape') action = 'close'
        else if (modal === 'fork' && key === 'Enter' && e.target.id === 'nx-title') action = 'fork'
        else if (modal === 'search' && e.target.id === 'nx-find') {
          if (key === 'ArrowUp' || key === 'ArrowDown') {
            e.preventDefault()
            cursor =
              (cursor + (key === 'ArrowUp' ? -1 : 1) + results.length) % (results.length || 1)
            all('.nx-result').forEach((el, i) => el.classList.toggle('sel', i === cursor))
            $('.nx-result.sel')?.scrollIntoView({ block: 'nearest' })
          }
          if (key === 'Enter' && results.length) action = 'result'
        } else if (cmd && key === 'Enter' && e.target.id === 'draft' && canQueue()) action = 'steer'
        if (!action) return
        e.preventDefault()
        e.stopImmediatePropagation()
        act(action, cursor)
      },
      true
    )
    main.addEventListener('input', (e) => {
      if (e.target.id !== 'nx-find') return
      term = e.target.value
      cursor = 0
      $('.nx-results').innerHTML = searchRows()
      $('.nx-results').scrollTop = 0
    })
    main.addEventListener('mousedown', (e) => {
      if (!e.target.closest('.nx-quote-action')) clearClip()
    })
    main.addEventListener('click', (e) => {
      if (e.target.classList.contains('nx-shade')) act('close')
    })
    main.addEventListener('mouseup', (e) => {
      const box = e.target.closest('.diffbody .snippet')
      const selection = window.getSelection()
      if (!box || !selection?.toString().trim() || !selection.rangeCount) return
      const range = selection.getRangeAt(0)
      const lines = [...box.children].filter((x) => range.intersectsNode(x))
      if (lines.length) showClip(lines)
    })
    main.addEventListener('dragstart', (e) => {
      const row = e.target.closest('[data-file]')
      if (row) e.dataTransfer.setData('text/x-nexus-file', row.dataset.file)
    })
    main.addEventListener('dragover', (e) => {
      if (
        !e.target.closest('.composer') ||
        !e.dataTransfer.types.some((t) => t === 'Files' || t === 'text/x-nexus-file')
      )
        return
      e.preventDefault()
      $('.composer').classList.add('nx-drop')
    })
    main.addEventListener('dragleave', (e) => {
      const zone = e.target.closest('.composer')
      if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove('nx-drop')
    })
    main.addEventListener('drop', (e) => {
      if (!e.target.closest('.composer')) return
      const row = e.dataTransfer.getData('text/x-nexus-file')
      const names = row ? [row] : Array.from(e.dataTransfer.files, (f) => f.name)
      if (!names.length) return
      e.preventDefault()
      names.forEach((n) => attach(n))
    })
  }
  return {
    after,
    act,
    preset,
    progress,
    restored,
    undoRow,
    alternateDiff,
    queue,
    references,
    afterMessage,
    updateSend,
    beforeSend,
    applyReferences,
    completed,
    attach
  }
}

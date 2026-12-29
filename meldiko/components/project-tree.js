function createProjectTree(api) {
  const { main, root, board, esc, ic, fill, line, img, render, toast } = api
  const mobile = board === 'mobile-actions'
  const $ = (s) => main.querySelector(s)
  const kind = { p: '项目', t: '工作树', s: '会话' }
  const icons = ['FolderOpen', 'FolderCode', 'Blocks', 'BookOpen', 'Image']
  const tones = ['sub', 'blue', 'purple', 'green', 'orange', 'red']
  const slug = (s) =>
    s
      .trim()
      .replaceAll(/[\\/:*?"<>|\s]+/g, '-')
      .replace(/^\.+/, '')
      .toLowerCase()
  const base = () => (api.host === 2 ? 'D:/Projects' : '~/Projects')
  function seed() {
    const [, , , , first, tree, title] = api.hostInfo
    const other =
      [
        ['Studio Index', 'Archive'],
        ['Launchpad', 'Dotfiles'],
        ['Motion', 'Playground']
      ][api.host] ?? []
    const items = []
    for (const [index, name] of [first, ...other].entries()) {
      const path = base() + '/' + slug(name)
      items.push({ id: 'p' + index, name, path, closed: !!index })
      if (!index) {
        items.push({
          id: 't0',
          parent: 'p0',
          name: tree,
          path: api.host === 1 ? path : path + '/.workspaces/' + tree
        })
        items.push(
          { id: 's0', parent: 't0', name: title, n: 0 },
          { id: 's1', parent: 't0', name: api.names()[1], n: 1 }
        )
      }
      items.push({
        id: 't' + (index + 1),
        parent: 'p' + index,
        name: !index && api.host === 1 ? 'ui/compact' : 'main',
        path: !index && api.host === 1 ? path + '/.workspaces/ui-compact' : path
      })
    }
    return { items, next: 10 }
  }
  const db = () => ((api.data.projectTrees ??= {})[api.host] ??= seed())
  const find = (id) => db().items.find((v) => v.id === id)
  const active = () => find('s' + api.selected)
  const parent = (item) => item && find(item.parent)
  const visible = (item) =>
    !!item && !item.archived && !item.removed && (!item.parent || visible(parent(item)))
  const children = (id) =>
    db()
      .items.filter((v) => v.parent === id && visible(v))
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  const currentTree = () => parent(active())
  const isRunning = (v) => api.running(v.n)
  const icon = (v) =>
    v.icon ||
    (v.id.startsWith('p')
      ? v.closed
        ? 'FolderClosed'
        : 'FolderOpen'
      : v.id.startsWith('t')
        ? 'PanelsTopLeft'
        : v.sources
          ? 'Merge'
          : 'MessageSquare')
  const siblings = (v) => children(v.parent).filter((other) => other !== v)
  let overlay = null,
    renaming = '',
    focusNext = '',
    scrollTo = '',
    dragId = '',
    lastClick,
    touch,
    ignoreClick = 0
  const command = (a, body, cl = '', label = '') =>
    `<button type="button" data-ws="${a}" class="${cl}" ${label ? `aria-label="${esc(label)}" title="${esc(label)}"` : ''}>${body}</button>`
  const micro = (a, g, label) => command(a, ic(g, 14), 'ib', label)
  const ok = (label, disabled = false) =>
    `<button type="submit" class="contrast" ${disabled ? 'disabled' : ''}>${label}</button>`
  const trail = (v) =>
    `<div class="ws-trail fl">${ic('FolderOpen', 14)}<span class="el">${esc(parent(v).name)}</span>${ic('ChevronRight', 12)}${ic('PanelsTopLeft', 13)}<span class="el">${esc(v.name)}</span></div>`
  const opened = (t) => children(t.id).filter((v) => !v.tabClosed)
  const inlineName = (v) =>
    `<input id="ws-inline" aria-label="重命名${kind[v.id[0]]}" maxlength="54" value="${esc(v.name)}">`
  function sessionRow(v) {
    const selected = active() === v
    const marker = isRunning(v) ? ic('LoaderCircle', 12, 'blue spin') : ic(icon(v), 13, 'mut')
    return `<button type="button" class="r-row ws-session ${selected ? 'cur' : ''}" data-rail-session="${v.id}" data-ws="railPick ${v.id}" aria-current="${selected}" title="${esc(v.name)}">
      <span class="ws-symbol">${marker}</span><span class="el">${esc(v.name)}</span>${fill}${v.pinned ? ic('Pin', 11, 'mut') : ''}</button>`
  }
  function row(v) {
    const { id, name } = v,
      tree = id[0] === 't',
      editing = renaming === id,
      picked = overlay?.id === id && overlay?.mode === 'menu',
      depth = tree ? 'in1' : 'topfolder'
    const group = tree && !mobile
    const head = group
      ? ic('Layers', 16, v.tint || 'sub')
      : ic(icon(v), tree ? 14 : 16, v.tint || (tree ? 'mut' : 'sub'))
    const sessions = tree ? opened(v) : []
    const count = sessions.length
    const disclosure =
      group && count && !editing
        ? `<button type="button" class="ws-fold" data-ws="fold ${id}" aria-expanded="${!v.closed}" aria-label="${v.closed ? '展开' : '收起'}${esc(name)}">${ic(v.closed ? 'ChevronRight' : 'ChevronDown', 14)}</button>`
        : ''
    const nested = group
      ? v.closed
        ? ''
        : sessions.map(sessionRow).join('')
      : tree || v.closed
        ? ''
        : children(id).map(row).join('')
    const tail = tree
      ? count
        ? `<small>${count}</small>`
        : ''
      : ic(v.closed ? 'ChevronRight' : 'ChevronDown', 13, 'mut')
    const target = editing
      ? `<div class="r-row ${depth} ws-edit">${head}${inlineName(v)}</div>`
      : command(
          'pick ' + id,
          head +
            `<span class="el">${esc(name)}</span>` +
            (v.pinned ? ic('Pin', 11, 'mut') : '') +
            fill +
            `<span class="ws-tail">${tail}</span>`,
          `r-row ${depth} ${currentTree() === v && !group ? 'cur' : ''}`
        )
    const shortcuts =
      (tree
        ? micro('session ' + id, 'Plus', '新建会话')
        : micro('tree ' + id, 'Plus', '新建工作树')) +
      micro('menu ' + id, 'Ellipsis', kind[id[0]] + '操作')
    return (
      `<div class="ws-item ${group ? 'ws-group' : ''} ${picked ? 'is-open' : ''} ${editing ? 'editing' : ''}" data-item="${id}" draggable="${!mobile && !renaming}">${target}${disclosure}${editing ? '' : `<div class="ws-controls">${shortcuts}</div>`}</div>` +
      nested
    )
  }
  function list() {
    return (
      children(undefined).map(row).join('') ||
      command('project', ic('FolderPlus', 14) + '添加项目', 'r-row mut')
    )
  }
  function tab(v) {
    const selected = v === active(),
      label = esc(v.name),
      editing = renaming === v.id
    const status = isRunning(v)
      ? ic('LoaderCircle', 13, 'blue spin')
      : v.pinned
        ? ic('Pin', 13)
        : v.sources
          ? ic('Merge', 14, 'purple')
          : ic('MessageSquare', 13)
    const pick = `<button type="button" role="tab" aria-selected="${selected}" tabindex="${selected ? 0 : -1}" title="${label}" data-ws="pick ${v.id}" class="ws-pick fl">${status}<span class="el">${label}</span></button>`
    const close = command(
      'closeTab ' + v.id,
      ic('X', 12),
      'ws-close',
      '关闭标签页「' + v.name + '」'
    )
    return `<div class="ws-tab ${selected ? 'cur' : ''} ${editing ? 'editing' : ''}" data-item="${v.id}" role="presentation" draggable="${!mobile && !renaming}">${editing ? inlineName(v) : pick + close}</div>`
  }
  function tabs(showList) {
    const t = currentTree()
    if (!t) return ''
    const all = children(t.id)
    const group = all.filter((v) => !v.tabClosed)
    const more = all.length > 3 || all.length !== group.length
    return `<div class="ws-tabs">
      <div class="ws-tablist" role="tablist" aria-label="${esc(t.name)} 的会话" data-scroll="sessions-${api.host}-${t.id}">${group.map(tab).join('')}</div>
      ${command('session ' + t.id, ic('Plus', 16), 'ws-add', '新建会话')}
      ${more ? `<div class="ws-all"><button type="button" data-act="pop:history" aria-expanded="${showList}" title="全部会话" aria-label="全部会话">${ic('ChevronDown', 15)}</button>${showList ? popup() : ''}</div>` : ''}
    </div>`
  }
  function menuFor(v) {
    const id = v.id
    const item = (a, g, text, extra = '') => command(a + ' ' + id, ic(g, 15) + text, 'mi ' + extra)
    const pin = item('pin', v.pinned ? 'PinOff' : 'Pin', v.pinned ? '取消置顶' : '置顶')
    const rename = item('rename', 'Pencil', '重命名')
    const folder = item('folder', 'FolderOpen', id[0] === 'p' ? '打开项目目录' : '打开工作目录')
    const archive = item('archive', 'Archive', '归档' + kind[id[0]])
    if (id[0] === 'p')
      return (
        item('tree', 'PanelsTopLeft', '新建工作树') +
        line +
        item('notes', 'BookOpen', '项目记忆') +
        item('edit', 'PenLine', '编辑项目') +
        pin +
        folder +
        line +
        item('remove', 'Trash2', '移除项目', 'red')
      )
    if (id[0] === 't')
      return (
        item('session', 'MessageSquarePlus', '新建会话') +
        line +
        rename +
        folder +
        item('copy', 'Copy', '复制路径') +
        line +
        archive
      )
    const merge = siblings(v).length ? item('merge', 'Merge', '合并会话') : ''
    return (
      rename +
      pin +
      line +
      item('handoff', 'Bot', '交给 Bot 处理…') +
      item('split', 'PanelRight', '在右侧打开') +
      merge +
      line +
      (isRunning(v) ? item('stop', 'Square', '停止执行', 'orange') : '') +
      archive
    )
  }
  function menuView(v) {
    return `<div class="pop ws-menu" role="menu" aria-label="${kind[v.id[0]]}操作"><div class="ws-menu-head fl">${ic(icon(v), 14, v.tint || 'mut')}<span class="el">${esc(v.name)}</span></div>${menuFor(v)}</div>`
  }
  function frame(title, symbol, content, submit = '', variant = '') {
    return `<div class="ws-shield"><form class="ws-sheet ${variant}" role="dialog" aria-modal="true" aria-label="${title}">
      <div class="ws-head fl">${ic(symbol, 17, 'sub')}<b>${title}</b>${fill}${micro('cancel', 'X', '关闭')}</div>
      <div class="ws-body">${content}</div>
      ${submit ? `<div class="ws-foot fl">${command('cancel', '取消', 'quiet')}${submit}</div>` : ''}</form></div>`
  }
  function field(label, key, value, placeholder = '', optional = false) {
    return `<label class="ws-field">${label}<input name="${key}" value="${esc(value)}" maxlength="${key === 'path' ? 180 : 54}" placeholder="${esc(placeholder)}" autocomplete="off" ${optional ? '' : 'required'}></label>`
  }
  function projectView(v) {
    const { title = '', tint = 'sub', symbol = 'FolderOpen', path = '' } = overlay
    const choices = (items, which, selection) =>
      items
        .map(
          (s, i) =>
            `<button type="button" aria-pressed="${s === selection}" aria-label="${which === 'tint' ? ['默认', '蓝色', '紫色', '绿色', '橙色', '红色'][i] : ['文件夹', '代码', '模块', '文档', '图像'][i]}" data-ws="${which} ${s}" class="ws-choice ${which === 'tint' ? s : ''}">${which === 'tint' ? '<i></i>' : ic(s, 17)}</button>`
        )
        .join('')
    return frame(
      v ? '编辑项目' : '新建项目',
      'FolderPlus',
      `
      <div class="fl ws-brand">${ic(symbol, 23, tint)}${field('项目名称', 'name', title, '输入项目名称')}</div>
      ${v ? `<div class="ws-path">${ic('Monitor', 13)}${esc(api.hostInfo[0])} · ${esc(v.path)}</div>` : field('项目目录', 'path', path, base() + '/项目名称', true)}
      <div class="ws-choices fl"><span>图标</span>${choices(icons, 'symbol', symbol)}</div>
      <div class="ws-choices fl"><span>颜色</span>${choices(tones, 'tint', tint)}</div>`,
      ok(v ? '保存' : '创建项目')
    )
  }
  function treeView(v) {
    const def = unique(v, '工作空间')
    return frame(
      '新建工作树',
      'PanelsTopLeft',
      `<div class="ws-trail fl">${ic('Monitor', 14)}${esc(api.hostInfo[0])}${ic('ChevronRight', 13)}${ic('FolderOpen', 14)}${esc(v.name)}</div>
      ${field('工作树名称', 'name', def)}
      ${field('工作目录', 'path', '', v.path + '/.workspaces/' + slug(def), true)}
      <label class="ws-check fl"><input type="checkbox" name="git">使用 Git 分支</label>
      <div class="ws-git" hidden>${field('起始分支', 'base', 'main', '', true)}${field('新分支', 'branch', '', '与工作树同名', true)}</div>
      <small>在独立目录中工作，保留原目录的文件和修改。</small>`,
      ok('创建工作树')
    )
  }
  function archiveView() {
    const rows = db()
      .items.filter((v) => v.archived && visible(parent(v)))
      .map((v) => {
        const t = parent(v)
        return `<div class="ws-stored fl">${ic(icon(v), 16, 'mut')}<span class="stack"><b>${esc(v.name)}</b><small>${kind[v.id[0]]} · ${esc(t.name)}</small></span>${fill}${command('restore ' + v.id, ic('ArchiveRestore', 14) + '恢复', 'quiet')}</div>`
      })
    return frame(
      '已归档',
      'Archive',
      `<div class="ws-trail fl">${ic('Monitor', 14)}${esc(api.hostInfo[0])} · ${rows.length} 项</div>` +
        (rows.join('') || '<div class="ws-none">暂无归档的工作树或会话</div>')
    )
  }

  const fullName = '完整上下文'
  const openSources = new Set()
  function snapshot(v, full = true) {
    const sent = api.sent(v.n)
    const records = v.fork ? [...v.fork.records] : api.seedMessages(v.n)
    if (v.sources) for (const s of v.sources) records.push(['来源', s.title], ...s.records)
    records.push(...sent)
    const dialogue = sent
      .filter(([by]) => by !== '工具')
      .map(([, text]) => text)
      .join(' ')
    let summary =
      v.sources?.map((s) => s.summary).join(' ') ||
      records
        .filter(([by]) => by !== '工具')
        .map(([, text]) => text)
        .join(' ')
    if (v.id === 's0' && !api.host)
      summary =
        '封面保留右下角的小屋，标题放左下。构建已通过，手机端还要检查遮挡。' +
        (sent.length ? ' ' + dialogue : '')
    if (v.id === 's1' && !api.host)
      summary =
        '优先加载冰岛南岸封面，延迟加载相册中的其余照片。' + (sent.length ? ' ' + dialogue : '')
    if (v.sources && sent.length) summary += ' ' + dialogue
    if (summary.length > 148) summary = summary.slice(0, 147) + '…'
    const files = [
      ...new Set([
        ...(v.sources?.flatMap((s) => s.files) || []),
        ...(!api.host && v.id === 's0'
          ? ['iceland-red-house.jpg', 'Home.tsx', 'home.css', 'journal.ts']
          : [])
      ])
    ]
    return {
      id: v.id,
      title: v.name,
      summary: summary || '暂无消息',
      records: full ? records : summary ? [['摘要', summary]] : [],
      files: full ? files : []
    }
  }
  function counts(source) {
    const tools = source.records.filter(([by]) => by === '工具').length
    const n = source.records.length - tools
    return `${n} 条消息${tools ? ' · ' + tools + ' 次工具调用' : ''}`
  }
  function transcript(source) {
    return `<div class="ws-history">${source.records.map(([who, text]) => `<div class="ws-record"><small>${esc(who)}</small>${who === '工具' ? `<pre>${esc(text)}</pre>` : `<div>${esc(text)}</div>`}</div>`).join('') || '<small>暂无历史消息</small>'}${source.files.length ? `<div class="ws-file-tags fl">${source.files.map((f) => `<span>${ic('File', 12)}${esc(f)}</span>`).join('')}</div>` : ''}</div>`
  }
  function mergeName(ids) {
    return (
      !api.host && ids.length === 2 && ids.includes('s0') && ids.includes('s1')
        ? '首页与图片加载'
        : ids.map((id) => find(id).name).join(' · ')
    ).slice(0, 54)
  }
  function mergeView(v) {
    const { ids, full, preview, title } = overlay
    const candidates = [v, ...siblings(v)]
    const rows = candidates
      .map((item) => {
        const source = snapshot(item, full)
        const open = preview === item.id,
          included = ids.includes(item.id)
        const primary = v === item
        return `<div class="ws-source fl">
        <label class="fl"><input type="checkbox" data-source="${item.id}" ${included ? 'checked' : ''} ${primary ? 'disabled' : ''}>
          ${ic(icon(item), 15, 'mut')}<span class="el">${esc(item.name)}</span>${primary ? '<small class="ws-badge">起始会话</small>' : ''}</label>
        <small>${full ? counts(source) : '摘要'}</small>
        ${command('preview ' + item.id, ic(open ? 'ChevronUp' : 'ChevronDown', 14), 'ib', '预览' + item.name)}</div>
        ${open ? transcript(source) : ''}`
      })
      .join('')
    const segment = (k, text, selected) =>
      `<button type="button" data-ws="mode ${k}" aria-pressed="${selected}">${text}</button>`
    const info = full
      ? '带入全部消息、文件引用和工具记录，不会重新执行命令。'
      : '只带入每段会话的要点，完整消息仍可在原会话查看。'
    return frame(
      '合并会话',
      'Merge',
      `
      ${trail(parent(v))}
      <div class="ws-subhead fl">同一工作树中的会话${fill}<small>已选 ${ids.length} / ${candidates.length}</small></div>
      <div class="ws-sources" data-scroll="merge-list">${rows}</div>
      <div class="fl ws-modes">上下文${fill}<div role="group" aria-label="合并范围">${segment('full', fullName, full)}${segment('brief', '仅摘要', !full)}</div></div>
      <small>${info}</small>
      ${field('新会话名称', 'name', title)}
    `,
      `<small class="fl">${ic('History', 13)}保留原会话</small>${fill}${ok('合并并继续', ids.length < 2)}`,
      'ws-merge'
    )
  }
  function mergedContent(v) {
    const sources = v.sources,
      mode = v.full ? fullName : '摘要'
    const all = sources.flatMap((s) => s.records),
      files = [...new Set(sources.flatMap((s) => s.files))]
    return `<div class="ws-result">
      <div class="ws-result-top fl"><span>${ic('Merge', 17)}</span><b>已合并 ${sources.length} 个会话的${mode}</b>${fill}${ic('CircleCheck', 16, 'green')}</div>
      <div class="ws-result-meta fl">${ic('PanelsTopLeft', 14)}<span class="el">${esc(parent(v).name)}</span> · ${v.full ? counts({ records: all }) : sources.length + ' 份摘要'}</div>
      ${sources
        .map((s) => {
          const key = api.host + '-' + v.id + '-' + s.id
          return `<details class="ws-history-item" data-history="${key}" ${openSources.has(key) ? 'open' : ''}><summary class="fl">${ic('ChevronRight', 13, 'mut')}<span class="el">${esc(s.title)}</span>${fill}<small>${v.full ? counts(s) : '摘要'}</small></summary>
      ${transcript(s)}${visible(find(s.id)) ? command('source ' + s.id, '打开原会话' + ic('ArrowUpRight', 13), 'ws-source-link') : ''}</details>`
        })
        .join('')}
      ${files.length ? `<div class="ws-file-tags fl">${files.map((f) => `<span>${ic('File', 12)}${esc(f)}</span>`).join('')}</div>` : ''}
      </div><div class="author fl">${api.nativeAvatar()}<b>Codex</b>${fill}<small>上下文要点</small></div>
      <div class="ws-brief">${sources.map((s) => `<p>${esc(s.summary)}</p>`).join('')}</div>`
  }
  function fresh(v) {
    return `<div class="fresh">${ic('MessageSquarePlus', 26, 'mut')}<b>${esc(v.name)}</b>${trail(parent(v))}<small>共享工作目录，使用独立上下文</small></div>`
  }
  function sidePanel() {
    const v = find(db().split)
    if (!visible(v)) return ''
    const s = snapshot(v)
    return `<div class="ws-side">
      <div class="fl ws-side-head">${trail(parent(v))}${fill}${micro('swap ' + v.id, 'ArrowRightLeft', '在主窗口打开')}</div>
      <div class="ws-side-feed" data-scroll="side-${api.host}-${v.id}">
        ${v.sources ? mergedContent(v) : ''}
        ${(v.sources ? api.sent(v.n) : s.records).map(([by, text]) => (by === '你' ? `<div class="question">${esc(text)}</div>` : by === '工具' ? `<details class="ws-side-tool"><summary>${ic('Terminal', 12)}${esc(text.split('\n')[0])}</summary><pre>${esc(text)}</pre></details>` : `<div class="author fl">${api.nativeAvatar()}<b>${esc(by)}</b></div><p>${esc(text)}</p>`)).join('')}
        ${s.records.length ? '' : fresh(v)}
      </div>
      <div class="ws-reply fl"><textarea id="ws-reply" aria-label="右侧会话草稿" placeholder="给 ${esc(api.persona(v.n))} 发消息" rows="2">${esc(api.draft(v.n))}</textarea>${command('reply ' + v.id, ic('ArrowUp', 15), 'send', '发送到右侧会话')}</div>
    </div>`
  }
  function view() {
    if (!overlay) return ''
    const v = find(overlay.id)
    switch (overlay.mode) {
      case 'menu':
        return menuView(v)
      case 'project':
      case 'edit':
        return projectView(v)
      case 'tree':
        return treeView(v)
      case 'archives':
        return archiveView()
      case 'remove':
        return frame(
          '移除项目',
          'FolderInput',
          `<p>从 Nexus 移除「${esc(v.name)}」及下属工作树和会话？</p><div class="ws-path">${ic('Monitor', 14)}${esc(v.path)}</div><small>磁盘上的目录和文件会保留。</small>`,
          '<button type="submit" class="quiet ws-danger">移除项目</button>'
        )
      case 'merge':
        return mergeView(v)
      case 'copy':
        return frame('工作目录', 'Copy', field('选中路径后复制', 'path', v.path))
      default:
        return ''
    }
  }
  function unique(v, title) {
    let name = title,
      i = 1
    while (children(v.id).some((child) => child.name === name)) name = title + ' ' + ++i
    return name
  }
  function reveal(v) {
    for (let p = parent(v); p; p = parent(p)) {
      p.closed = false
    }
    api.expand()
    scrollTo = v.n == null ? v.id : v.parent
  }
  function createSession(t, title, context = {}) {
    const n = db().next++
    const v = {
      id: 's' + n,
      n,
      name: title || unique(t, '新会话'),
      parent: t.id,
      auto: !title,
      ...context
    }
    db().items.push(v)
    if (t !== currentTree() || t.closed) reveal(v)
    api.select(n)
    focusNext = '#draft'
    return v
  }
  function begin(mode, v, anchor) {
    api.clear()
    overlay = { mode, id: v?.id, anchor }
    if (mode === 'edit')
      Object.assign(overlay, { title: v.name, tint: v.tint, symbol: v.icon || 'FolderOpen' })
    if (mode === 'merge') {
      const others = siblings(v)
      const ids = others.length === 1 ? [v.id, others[0].id] : [v.id]
      Object.assign(overlay, { ids, title: mergeName(ids), full: true })
    }
    if (['project', 'edit', 'tree', 'copy'].includes(mode)) focusNext = '.ws-sheet input'
  }
  function applyMerge(v) {
    const { ids, full, title } = overlay
    if (ids.length < 2 || ids.some((id) => !visible(find(id)) || find(id).parent !== v.parent))
      return
    const sources = ids.map((id) => snapshot(find(id), full))
    createSession(parent(v), title.trim() || mergeName(ids), { sources, full })
  }

  function repaint() {
    if (api.leave()) {
      overlay = null
      return
    }
    render()
  }
  function close() {
    if (overlay?.id) focusNext = `[data-ws="pick ${overlay.id}"]`
    overlay = null
  }
  function submit(form) {
    const v = find(overlay.id),
      values = Object.fromEntries(new FormData(form))
    const name = values.name?.trim(),
      path = values.path?.trim() || form.elements.path?.placeholder
    const mode = overlay.mode
    if (mode !== 'remove' && !name) {
      form.elements.name.focus()
      return
    }
    if (
      ['project', 'tree'].includes(mode) &&
      db().items.some((i) => !i.removed && i.path === path)
    ) {
      form.elements.path.setCustomValidity('该目录已存在，请选择其他目录')
      form.elements.path.reportValidity()
      return
    }
    switch (mode) {
      case 'project':
      case 'edit': {
        const project = v || { id: 'p' + db().next++, path }
        Object.assign(project, { name, icon: overlay.symbol, tint: overlay.tint })
        if (!v) {
          db().items.unshift(project, {
            id: 't' + db().next++,
            parent: project.id,
            name: '默认工作空间',
            path
          })
        }
        reveal(project)
        break
      }
      case 'tree': {
        const t = { id: 't' + db().next++, name, path, parent: v.id }
        if (values.git) {
          t.base = values.base || 'main'
          t.branch = values.branch || slug(name)
        }
        db().items.push(t)
        reveal(t)
        focusNext = `[data-ws="session ${t.id}"]`
        break
      }
      case 'remove':
        v.removed = true
        redirectHidden()
        break
      case 'merge':
        applyMerge(v)
        break
    }
    overlay = null
    repaint()
  }
  function redirectHidden() {
    const a = active()
    if (a && !visible(a)) {
      const t = parent(a)
      if (visible(t)) choose(t.id)
      else api.select(db().items.find((i) => i.n != null && visible(i) && !i.tabClosed)?.n ?? -1)
    }
    if (db().split && !visible(find(db().split))) closeSplit()
    if (!visible(find(db().folder))) delete db().folder
  }
  function rename(v) {
    overlay = null
    renaming = v.id
    focusNext = '#ws-inline'
  }
  function finishEdit(commit) {
    const v = find(renaming)
    if (!v) return
    const name = $('#ws-inline')?.value.trim()
    if (commit && name) {
      v.name = name
      v.auto = false
    }
    renaming = ''
    focusNext = `[data-ws="pick ${v.id}"]`
    render()
  }
  function closeSplit() {
    delete db().split
    api.closePanel('linked')
  }
  function sideBySide(v) {
    db().split = v.id
    if (v === active()) {
      const other = opened(parent(v)).find((item) => item !== v)
      if (other) api.select(other.n)
      else createSession(parent(v))
    }
    api.panel('linked')
    focusNext = '#ws-reply'
  }
  function rememberTab() {
    const v = active()
    if (!v) return
    parent(v).last = v.id
    v.tabClosed = false
  }
  function closeTab(v) {
    const t = parent(v)
    const group = opened(t)
    const i = group.indexOf(v)
    if (i === -1) return
    const empty = v.auto && !api.draft(v.n) && !api.sent(v.n).length && !isRunning(v)
    if (db().split === v.id) closeSplit()
    if (empty) db().items.splice(db().items.indexOf(v), 1)
    else v.tabClosed = true
    if (v.n === api.selected) {
      const next = group[i + 1] || group[i - 1]
      if (next) {
        if (db().split === next.id) closeSplit()
        api.select(next.n)
        focusNext = `[data-ws="pick ${next.id}"]`
      } else createSession(t)
    }
  }
  function choose(id) {
    const v = find(id)
    if (!visible(v)) return
    if (v.id[0] === 't') {
      v.closed = false
      const group = opened(v)
      const target = group.find((item) => item.id === v.last) || group[0]
      if (target) choose(target.id)
      else createSession(v)
      return
    }
    if (v.n != null) {
      if (db().split === v.id && active() !== v) {
        if (visible(active())) db().split = active().id
        else closeSplit()
      }
      if (currentTree() !== parent(v)) reveal(v)
      api.select(v.n)
    } else v.closed = !v.closed
    focusNext = `[data-ws="pick ${id}"]`
  }
  function sendRight(v) {
    const value = $('#ws-reply').value.trim()
    if (!value) {
      $('#ws-reply').focus()
      return
    }
    api.send(v.n, value)
    focusNext = '#ws-reply'
    render()
    const feed = $('.ws-side-feed')
    feed.scrollTop = feed.scrollHeight
  }
  async function copyPath(v) {
    try {
      await navigator.clipboard.writeText(v.path)
      toast('已复制工作目录')
    } catch {
      begin('copy', v)
      render()
    }
  }
  function dispatch(action, anchor) {
    const [code, id] = action.split(' '),
      v = find(id)
    if (['cancel', 'preview', 'mode', 'symbol', 'tint'].includes(code)) {
      if (code === 'cancel') close()
      if (code === 'preview') overlay.preview = overlay.preview === id ? null : id
      if (code === 'mode') overlay.full = id === 'full'
      if (code === 'symbol' || code === 'tint') overlay[code] = id
      render()
      return
    }
    const previous = overlay
    overlay = null
    api.clear()
    switch (code) {
      case 'notes':
        return api.notes(id)
      case 'menu':
        if (previous?.id !== id || previous.mode !== 'menu' || anchor) begin('menu', v, anchor)
        break
      case 'edit':
      case 'project':
      case 'tree':
      case 'remove':
      case 'archives':
      case 'merge':
        begin(code, v)
        break
      case 'rename':
        rename(v)
        break
      case 'fold':
        v.closed = !v.closed
        focusNext = `[data-ws="fold ${id}"]`
        break
      case 'railPick':
        choose(id)
        focusNext = `[data-rail-session="${id}"]`
        break
      case 'pick': {
        const now = Date.now()
        if (!mobile && lastClick?.id === id && now - lastClick.time < 420) {
          if (v.id[0] === 'p') v.closed = !v.closed
          rename(v)
          lastClick = null
        } else {
          lastClick = { id, time: now }
          choose(id)
        }
        break
      }
      case 'closeTab':
        closeTab(v)
        break
      case 'pin':
        v.pinned = !v.pinned
        reveal(v)
        break
      case 'session':
        createSession(v)
        break
      case 'folder':
        db().folder = id
        api.panel('files')
        break
      case 'copy':
        render()
        return copyPath(v)
      case 'archive':
        v.archived = true
        redirectHidden()
        toast('已归档' + kind[id[0]] + ' · 可从项目菜单恢复')
        break
      case 'restore':
        v.archived = false
        reveal(v)
        toast('已恢复「' + v.name + '」')
        break
      case 'stop':
        api.stop(v.n)
        break
      case 'handoff':
        choose(id)
        focusNext = ''
        api.handoff()
        break
      case 'split':
        sideBySide(v)
        break
      case 'reply':
        return sendRight(v)
      case 'source':
      case 'swap':
        if (visible(v)) {
          if (code === 'swap' && !active()) api.closePanel('linked')
          choose(v.id)
        }
        break
      case 'phoneBack':
        phoneHome()
        break
    }
    repaint()
  }
  function phoneHome() {
    main.classList.remove('show-content', 'show-panel')
  }
  function locate() {
    const current = $('.ws-tab.editing') || $('.ws-tab.cur')
    if (current) {
      const bar = current.parentElement
      const left = current.offsetLeft
      const right = left + current.offsetWidth
      if (left < bar.scrollLeft) bar.scrollLeft = left
      else if (right > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = right - bar.clientWidth
    }
    const popup = $('.ws-menu')
    if (popup) {
      const row = $(`[data-item="${overlay.id}"]`)
      if (row && !mobile) {
        const rect = row.getBoundingClientRect(),
          bounds = main.getBoundingClientRect(),
          z = main.offsetWidth / bounds.width
        const tab = row.classList.contains('ws-tab')
        const x =
          overlay.anchor?.x ??
          (tab ? (rect.left - bounds.left) * z : (rect.right - bounds.left) * z - 4)
        const y = overlay.anchor?.y ?? ((tab ? rect.bottom : rect.top) - bounds.top) * z + 5
        popup.style.left =
          Math.max(8, Math.min(x, root.clientWidth - popup.offsetWidth - 12)) + 'px'
        popup.style.top =
          Math.max(8, Math.min(y, main.offsetHeight - popup.offsetHeight - 12)) + 'px'
      }
      popup.querySelectorAll('button').forEach((button) => button.setAttribute('role', 'menuitem'))
      popup.querySelector('button').focus({ preventScroll: true })
    }
    if (scrollTo) {
      const row = $(`[data-item="${scrollTo}"]`)
      const body = $('.railbody')
      if (row && body) {
        const bounds = body.getBoundingClientRect(),
          r = row.getBoundingClientRect()
        if (r.top < bounds.top || r.bottom > bounds.bottom)
          body.scrollTop += ((r.top - bounds.top) * body.offsetHeight) / bounds.height - 80
      }
      scrollTo = ''
    }
    if (focusNext) {
      const el = $(focusNext)
      if (el) {
        el.focus({ preventScroll: true })
        if (el.tagName === 'INPUT') el.select()
      }
      focusNext = ''
    } else if (overlay && overlay.mode !== 'menu')
      $('.ws-sheet button')?.focus({ preventScroll: true })
  }
  function onPointerMenu(e, row) {
    const r = main.getBoundingClientRect(),
      z = main.offsetWidth / r.width
    dispatch('menu ' + (row.dataset.item || row.dataset.railSession), {
      x: (e.clientX - r.left) * z + 3,
      y: (e.clientY - r.top) * z + 2
    })
  }
  function clearTouch() {
    clearTimeout(touch?.timer)
    touch = null
  }
  function markDrag(e) {
    const row = e.target.closest('[data-item]')
    if (!dragId || !row) return null
    const a = find(dragId),
      b = find(row.dataset.item)
    if (a === b || a.parent !== b.parent || !!a.pinned !== !!b.pinned) return null
    e.preventDefault()
    const rect = row.getBoundingClientRect(),
      after =
        a.n != null
          ? e.clientX > rect.left + rect.width / 2
          : e.clientY > rect.top + rect.height / 2
    row.classList.toggle('ws-before', !after)
    row.classList.toggle('ws-after', after)
    return { a, b, after }
  }
  function bind() {
    main.addEventListener(
      'toggle',
      (e) => {
        const key = e.target.dataset.history
        if (!key || !e.target.isConnected) return
        if (e.target.open) openSources.add(key)
        else openSources.delete(key)
      },
      true
    )
    main.addEventListener(
      'wheel',
      (e) => {
        const bar = e.target.closest('.ws-tablist')
        if (!bar || e.ctrlKey || e.deltaX || bar.scrollWidth <= bar.clientWidth) return
        e.preventDefault()
        bar.scrollLeft += e.deltaY
      },
      { passive: false }
    )
    main.addEventListener('auxclick', (e) => {
      const tab = e.target.closest('.ws-tab')
      if (e.button !== 1 || !tab || renaming) return
      e.preventDefault()
      dispatch('closeTab ' + tab.dataset.item)
    })
    main.addEventListener('contextmenu', (e) => {
      const row = e.target.closest('[data-item],[data-rail-session]')
      if (!row || renaming || e.target.closest('input')) return
      e.preventDefault()
      clearTouch()
      onPointerMenu(e, row)
    })
    main.addEventListener('pointerdown', (e) => {
      const row = e.target.closest('[data-item]')
      if (
        !row ||
        renaming ||
        (!mobile && e.pointerType === 'mouse') ||
        e.button !== 0 ||
        e.target.closest('.ws-controls')
      )
        return
      clearTouch()
      touch = {
        x: e.clientX,
        y: e.clientY,
        timer: setTimeout(() => {
          ignoreClick = Date.now() + 440
          onPointerMenu(e, row)
          clearTouch()
        }, 480)
      }
    })
    main.addEventListener('pointermove', (e) => {
      if (touch && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 9) clearTouch()
    })
    for (const name of ['pointerup', 'pointercancel', 'scroll'])
      main.addEventListener(name, clearTouch, true)
    main.addEventListener('dragstart', (e) => {
      const row = e.target.closest('[data-item]')
      if (!row || renaming || mobile) return
      dragId = row.dataset.item
      e.dataTransfer.setData('text/plain', find(dragId).name)
      e.dataTransfer.effectAllowed = 'move'
    })
    main.addEventListener('dragover', markDrag)
    main.addEventListener('dragleave', (e) =>
      e.target.closest('[data-item]')?.classList.remove('ws-after', 'ws-before')
    )
    main.addEventListener('dragend', () => {
      dragId = ''
      main
        .querySelectorAll('.ws-after,.ws-before')
        .forEach((el) => el.classList.remove('ws-after', 'ws-before'))
    })
    main.addEventListener('drop', (e) => {
      const target = markDrag(e)
      dragId = ''
      if (!target) return
      const { a, b, after } = target,
        items = db().items
      items.splice(items.indexOf(a), 1)
      items.splice(items.indexOf(b) + Number(after), 0, a)
      render()
    })
    root.addEventListener(
      'click',
      (e) => {
        if (ignoreClick > Date.now() && !e.target.closest('.ws-menu')) {
          e.preventDefault()
          e.stopImmediatePropagation()
          return
        }
        const b = e.target.closest('[data-ws]')
        if (!b?.dataset.ws.startsWith('pick ')) lastClick = null
        if (b) {
          e.preventDefault()
          e.stopImmediatePropagation()
          dispatch(b.dataset.ws)
          return
        }
        const submitter = e.target.closest('.ws-sheet button[type="submit"]')
        if (submitter) {
          e.stopImmediatePropagation()
          e.preventDefault()
          if (submitter.form.reportValidity()) submit(submitter.form)
          return
        }
        if (e.target.closest('.ws-sheet,.ws-menu')) {
          e.stopPropagation()
          return
        }
        if (overlay) {
          const block = overlay.mode !== 'menu' || mobile || e.target === main
          overlay = null
          if (block || !e.target.closest('[data-act]')) render()
          if (block) {
            e.stopImmediatePropagation()
            e.preventDefault()
          }
        }
      },
      true
    )
    main.addEventListener('submit', (e) => {
      if (e.target.matches('.ws-sheet')) {
        e.preventDefault()
        submit(e.target)
      }
    })
    main.addEventListener('input', (e) => {
      const el = e.target
      if (el.id === 'ws-reply') {
        const v = find(db().split)
        api.setDraft(v.n, el.value)
        if (active() === v && $('#draft')) $('#draft').value = el.value
      }
      if (!overlay || !el.closest('.ws-sheet')) return
      if (el.name === 'name') {
        overlay.title = el.value
        const path = $('.ws-sheet input[name="path"]')
        if (path && !path.value) {
          path.placeholder =
            (overlay.mode === 'tree' ? find(overlay.id).path + '/.workspaces' : base()) +
            '/' +
            slug(el.value)
          path.setCustomValidity('')
        }
      }
      if (el.name === 'path') {
        el.setCustomValidity('')
        overlay.path = el.value
      }
      if (el.name === 'git') $('.ws-git').hidden = !el.checked
    })
    main.addEventListener('change', (e) => {
      if (e.target.dataset.source && overlay?.mode === 'merge') {
        const was = mergeName(overlay.ids)
        overlay.ids = [...main.querySelectorAll('[data-source]:checked')].map(
          (input) => input.dataset.source
        )
        if (overlay.title === was) overlay.title = mergeName(overlay.ids)
        focusNext = `[data-source="${e.target.dataset.source}"]`
        render()
      }
    })
    main.addEventListener('focusout', (e) => {
      if (e.target.id === 'ws-inline' && renaming) {
        const id = renaming
        setTimeout(() => {
          if (renaming === id) finishEdit(true)
        }, 140)
      }
    })
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.isComposing) return
        const handle = () => {
          e.preventDefault()
          e.stopImmediatePropagation()
        }
        if (renaming && ['Escape', 'Enter'].includes(e.key)) {
          handle()
          finishEdit(e.key === 'Enter')
          return
        }
        if (overlay) {
          if (e.key === 'Escape') {
            handle()
            dispatch('cancel')
            return
          }
          if (e.key === 'Enter' && e.target.closest('.ws-sheet input')) {
            handle()
            $('.ws-sheet button[type=submit]')?.click()
            return
          }
          const controls = [
            ...main.querySelectorAll(
              '.ws-menu button,.ws-sheet button:not(:disabled),.ws-sheet input:not(:disabled)'
            )
          ].filter((el) => el.offsetWidth)
          const menu = overlay.mode === 'menu'
          if (e.key === 'Tab' || (menu && ['ArrowDown', 'ArrowUp'].includes(e.key))) {
            handle()
            const step = e.key === 'ArrowUp' || e.shiftKey ? -1 : 1
            controls[
              (controls.indexOf(document.activeElement) + step + controls.length) % controls.length
            ]?.focus()
          }
          return
        }
        if (e.target.id === 'ws-reply' && e.key === 'Enter' && !e.shiftKey) {
          handle()
          sendRight(find(db().split))
          return
        }
        if (e.target.closest('input,textarea')) return
        if (
          e.target.matches('[role="tab"].ws-pick') &&
          ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)
        ) {
          handle()
          const group = opened(currentTree())
          const step = e.key === 'ArrowLeft' ? -1 : 1
          const index =
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? group.length - 1
                : (group.indexOf(active()) + step + group.length) % group.length
          dispatch('source ' + group[index].id)
          return
        }
        const id = e.target.closest('[data-item]')?.dataset.item ?? active()?.id
        if (id && $(`[data-item="${id}"]`)) {
          if (e.key === 'F2') {
            handle()
            dispatch('rename ' + id)
          }
          if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
            handle()
            dispatch('menu ' + id)
          }
        }
      },
      true
    )
  }

  let presetDone = false
  function preset() {
    if (presetDone && !(mobile && api.data.mobileTarget)) return
    presetDone = true
    const a = find('s0'),
      b = find('s1'),
      t = find('t0'),
      p = find('p0')
    switch (board) {
      case 'projects':
        begin('menu', p)
        break
      case 'tree-menu':
        begin('menu', t)
        break
      case 'session-menu':
        begin('menu', a)
        break
      case 'mobile-actions': {
        const target = find(api.data.mobileTarget) || a
        delete api.data.mobileTarget
        if (target.n != null && visible(target)) api.select(target.n)
        if (visible(target)) begin('menu', target)
        break
      }
      case 'create-project':
        begin('project')
        break
      case 'edit-project':
        begin('edit', p)
        break
      case 'remove-project':
        begin('remove', find('p1'))
        break
      case 'create-tree':
        begin('tree', p)
        break
      case 'rename-item':
        rename(t)
        break
      case 'new-session':
        createSession(t)
        break
      case 'session-split':
        sideBySide(b)
        break
      case 'archived-items':
        b.archived = true
        find('t1').archived = true
        begin('archives')
        break
      case 'merge-sessions':
      case 'merge-preview':
      case 'merged-session':
        begin('merge', a)
        if (board === 'merge-preview') overlay.preview = a.id
        if (board === 'merged-session') {
          applyMerge(a)
          overlay = null
          focusNext = ''
        }
        break
    }
  }
  function folder() {
    const target = find(db().folder) || currentTree() || find('t0')
    const project = parent(target) || target
    return `<div class="diffintro fl">${ic('FolderOpen', 15)}<span class="el">${esc(project.name)}</span>${fill}${target !== project ? ic('PanelsTopLeft', 13) + `<span class="el">${esc(target.name)}</span>` : ''}</div>
    <div class="ws-directory">${ic('Monitor', 13)}<span>${esc(api.hostInfo[0])} · ${esc(target.path)}</span>${micro('copy ' + target.id, 'Copy', '复制路径')}</div>`
  }
  function popup() {
    const t = currentTree(),
      a = active()
    if (!t) return ''
    return `<div class="pop treemenu"><div class="caption-label">${esc(parent(t).name)} · ${esc(t.name)}</div>${children(
      t.id
    )
      .map((v) =>
        command(
          'source ' + v.id,
          `<span class="el">${esc(v.name)}</span>` +
            fill +
            (v === a ? ic('Check', 14) : v.tabClosed ? '<small>已关闭</small>' : ''),
          'mi'
        )
      )
      .join('')}${line}${command('session ' + t.id, ic('Plus', 14) + '新建会话', 'mi')}</div>`
  }
  function content() {
    const v = active()
    if (!v) return ''
    if (v.fork) {
      const f = v.fork,
        source = find(f.id)
      return `<div class="nx-ancestry fl">${ic('CornerDownRight', 15, 'blue')}分叉自 ${visible(source) ? command('pick ' + f.id, esc(f.title) + ic('ArrowUpRight', 13), 'ba-link') : esc(f.title)}${fill}${esc(parent(v).name)}</div>
      <details class="nx-transcript" open><summary>${counts(f)} · 已继承</summary>${transcript(f)}</details>
      <div class="nx-separate fl">从这里独立继续</div>`
    }
    if (v.sources) return mergedContent(v)
    return v.n >= 10 ? (api.sent(v.n).length ? trail(parent(v)) : fresh(v)) : ''
  }
  function after() {
    const markup = view()
    if (markup) main.insertAdjacentHTML('beforeend', markup)
    if (mobile) {
      const bar = $(main.classList.contains('show-panel') ? '.tabstrip' : '.conversationbar')
      if (bar) bar.insertAdjacentHTML('afterbegin', micro('phoneBack', 'ArrowLeft', '回到项目'))
    }
    locate()
  }
  function onSend(n, text) {
    const v = find('s' + n)
    if (v?.auto) {
      v.name = text.trim().slice(0, 22)
      v.auto = false
    }
  }
  bind()
  return {
    list,
    tabs,
    rememberTab,
    command,
    micro,
    active,
    currentTree,
    content,
    after,
    preset,
    sidePanel,
    folder,
    popup,
    onSend,
    choose,
    available: () => db().items.filter(visible),
    snapshot,
    fork(source, title) {
      const t = currentTree()
      return createSession(t, unique(t, title), { fork: source })
    },
    splitName: () => find(db().split)?.name || '会话',
    resetFolder: () => {
      delete db().folder
    },
    header: () => micro('archives', 'Ellipsis', '已归档') + micro('project', 'Plus', '新建项目')
  }
}

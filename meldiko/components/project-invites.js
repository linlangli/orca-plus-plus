function createProjectInvites(api, bots) {
  const { main, board, esc, ic, img, fill, render, toast } = api
  const { state, list, find, projectFor, action, avatar, modelTitle, included } = bots
  const $ = (selector) => main.querySelector(selector)
  const store = () => (state().invites ??= {})
  const local = (n = api.session) => (store()[n] ??= { jobs: {} })
  const recipient = (n = api.session) => find(store()[n]?.to)
  const jobAt = (n, index) => store()[n]?.jobs[index]
  const active = (job) => job.status === 'running'
  const example = () => !api.host && api.session === 0
  const prompt = '对比一下小屏上的封面排版，给我看看调整前后的效果。'
  const followup = '平板上的标题也需要缩小吗？'
  let scrollEnd = false
  let timer
  const open = (type, props = {}) => bots.overlay({ type, ...props })
  const picker = () => bots.layer?.type === 'switch'
  function targets() {
    const q = bots.layer.query.trim().toLowerCase()
    return list()
      .filter(
        (b) =>
          !b.disabled && [b.name, b.role, modelTitle(b)].some((t) => t.toLowerCase().includes(q))
      )
      .sort((a, b) => Number(b.id === 'b1') - Number(a.id === 'b1'))
  }
  function choices() {
    const { at, cursor } = bots.layer
    const rows = targets()
    const item = (content, key, i, label) =>
      action(key, content, 'mi pi-option' + (i === cursor ? ' sel' : ''), label)
    const file =
      at &&
      ['Home.tsx', 'home.css', 'journal.ts', 'iceland-red-house.jpg'].find((f) =>
        f.toLowerCase().includes(bots.layer.query.toLowerCase())
      )
    return (
      rows
        .map((b, i) =>
          item(
            avatar(b, 25) +
              `<b class="el">${esc(b.name)}</b><span class="el pi-role">${esc(b.role)}</span>` +
              fill +
              (b.fault ? bots.indicator(b) : `<small>${esc(modelTitle(b))}</small>`) +
              (i === cursor ? '<kbd>↵</kbd>' : ''),
            'join ' + b.id,
            i,
            '邀请 ' + b.name
          )
        )
        .join('') +
      (at && (file || !rows.length)
        ? item(
            ic('File', 15) +
              '引用文件' +
              fill +
              '<small>' +
              esc((bots.layer.query && file) || '浏览项目文件') +
              '</small>',
            'inviteFile ' + ((bots.layer.query && file) || ''),
            rows.length,
            '引用文件'
          )
        : '') +
      (!at && !rows.length ? '<div class="pi-empty">没有匹配的 Bot</div>' : '')
    )
  }
  function menu() {
    const { at, query } = bots.layer
    return `<div class="pop ba-pop pi-picker" role="dialog" aria-label="邀请 Bot 参与">
      <div class="pi-query fl">${at ? ic('Bot', 16) + '<b class="el">邀请 Bot</b>' : ic('Search', 15) + '<input autocomplete="off" aria-label="搜索 Bot" id="pi-search" placeholder="搜索 Bot、职责或模型" value="' + esc(query) + '">'}${fill}<small>仅本次 · 留在项目中</small></div>
      <div class="pi-options">${choices()}</div>
      <div class="menu-rule"></div>${action('handoff', ic('ArrowUpRight', 15) + '交给 Bot 处理' + fill + '<small>转到独立聊天</small>' + ic('ChevronRight', 12), 'mi pi-route')}</div>`
  }
  function updateOptions() {
    const options = $('.pi-options')
    if (!options) return
    options.innerHTML = choices()
    options.querySelector('.sel')?.scrollIntoView({ block: 'nearest' })
  }
  function input(input) {
    if (input.id === 'pi-search' && picker()) {
      bots.layer.query = input.value
      bots.layer.cursor = 0
      return updateOptions()
    }
    if (input.id !== 'draft' || !projectFor(api.session)) return
    const end = input.selectionStart
    const named = input.value.match(/^[@＠]([^\s@＠]+)\s+/u)
    const typed =
      named && list().find((b) => valid(b) && b.name.toLowerCase() === named[1].toLowerCase())
    if (typed) {
      choose(typed)
      input.value = input.value.slice(named[0].length)
      api.setDraft(input.value)
      bots.focus('#draft')
      render()
      return
    }
    const match = input.value.slice(0, end).match(/(?:^|[\s，。])[@＠]([^\s@＠]*)$/u)
    if (!match) {
      if (picker() && bots.layer.at) {
        bots.overlay(null)
        $('.pi-picker')?.remove()
      }
      return
    }
    const at = { start: end - match[1].length - 1, end }
    open('switch', { at, query: match[1], cursor: 0 })
    if ($('.pi-options')) updateOptions()
    else {
      $('.ba-pop')?.remove()
      main.insertAdjacentHTML('beforeend', menu())
    }
    bots.position($('.pi-picker'))
  }
  function keydown(e) {
    if (e.isComposing || !['draft', 'pi-search'].includes(e.target.id)) return false
    if (!picker()) {
      if (e.target.id === 'draft' && e.key === 'Backspace' && !e.target.value && recipient()) {
        e.preventDefault()
        bots.dispatch('leave')
        return true
      }
      return false
    }
    if (!['ArrowUp', 'ArrowDown', 'Enter', 'Escape', 'Tab'].includes(e.key) || e.shiftKey)
      return false
    const keys = main.querySelectorAll('.pi-option')
    e.preventDefault()
    if (e.key === 'Escape') {
      bots.overlay(null)
      $('.pi-picker')?.remove()
      $('#draft')?.focus()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (keys.length)
        bots.layer.cursor =
          (bots.layer.cursor + (e.key === 'ArrowUp' ? -1 : 1) + keys.length) % keys.length
      updateOptions()
    } else if (bots.layer.cursor < keys.length) bots.dispatch(keys[bots.layer.cursor].dataset.ba)
    return true
  }
  function replaceToken(value = '') {
    const at = bots.layer?.at
    if (!at) return
    const text = api.draft()
    api.setDraft((text.slice(0, at.start) + value + text.slice(at.end)).trimStart())
  }
  function groups(n) {
    const [, notes, items] = included(null, n)
    return [
      ...items
        .filter((g) => g.lines.length)
        .map((g) => ({
          ...g,
          detail:
            g.id === 'files'
              ? g.lines.length + ' 个文件'
              : g.lines.length + (g.id === 'tools' ? ' 次调用' : ' 条消息')
        })),
      ...(notes.length
        ? [
            {
              id: 'notes',
              name: '项目约定',
              g: 'BookOpen',
              detail: notes.length + ' 条',
              lines: notes.map((m) => m.text)
            }
          ]
        : [])
    ]
  }
  function picked(n) {
    return groups(n).filter((g) => !local(n).excluded?.includes(g.id))
  }
  function scope() {
    const b = recipient(),
      items = groups(api.session)
    return `<div class="pop ba-pop pi-scope" role="dialog" aria-label="本次上下文">
      <div class="fl pi-title">${avatar(b, 18)}<b class="el">发给 ${esc(b.name)}</b>${fill}${ic('LockKeyhole', 13)}仅本次 · 只读</div>
      ${
        items
          .map((g) => {
            const enabled = !local().excluded.includes(g.id)
            return action(
              'inviteGroup ' + g.id,
              ic(g.g, 15) +
                g.name +
                fill +
                '<small class="el">' +
                esc(g.detail) +
                '</small><span class="pi-toggle">' +
                (enabled ? ic('Check', 12) : '') +
                '</span>',
              'mi pi-group' + (enabled ? ' selected' : ''),
              '切换' + g.name + ' · ' + g.lines.join(' / ').slice(0, 170)
            )
          })
          .join('') || '<div class="pi-empty">只发送本次请求</div>'
      }
      <div class="menu-rule"></div><div class="fl pi-foot">不带入 Bot 私聊，不写入长期记忆。${fill}${action('inviteScope', '完成', 'ba-link')}</div></div>`
  }
  function address() {
    const b = recipient()
    if (!b || !projectFor(api.session)) return ''
    const count = picked(api.session).length,
      reply = local().jobs[local().reply]
    return `<div class="pi-address fl">
      <div class="ba-joined fl">${action('switch', avatar(b, 17) + '<b class="el">@' + esc(b.name) + '</b>', 'pi-person', '更换本次邀请的 Bot')}${action('leave', ic('X', 12), 'ba-leave', '取消本次邀请')}</div>
      <span class="el pi-model">${reply ? '追问 · ' + esc(reply.answer) : '仅本次，发送后回到 ' + esc(mainName())}</span>${fill}
      ${action('inviteScope', ic('Layers', 14) + '共享范围 · ' + count + ic(bots.layer?.type === 'inviteScope' ? 'ChevronDown' : 'ChevronUp', 12), 'pi-context', '调整本次共享的上下文')}
      </div>`
  }
  function choose(b, reply) {
    const s = local()
    s.to = b?.id
    s.reply = reply
    s.excluded = reply == null ? [] : [...(s.jobs[reply]?.excluded || [])]
    bots.overlay(null)
  }
  function plan(b, n, reply) {
    const home = !api.host && n === 0
    const context = picked(n)
    const has = (id) => context.some((g) => g.id === id)
    const request = [
      'MessageSquare',
      '提取任务上下文',
      context.length
        ? 'context.select  ' + context.map((g) => g.name + ' × ' + g.lines.length).join('  ·  ')
        : 'context.select  本次请求',
      '0.4 s'
    ]
    if (home && b.id === 'b1' && has('files')) {
      return {
        kind: reply != null ? 'reply' : 'cover',
        steps: [
          request,
          [
            'FileCode2',
            '读取封面样式',
            'read_file  src/pages/Home.tsx\nread_file  src/styles/home.css',
            '0.8 s'
          ],
          [
            'Globe',
            reply != null ? '复核平板布局' : '对比手机截图',
            'browser_resize  ' +
              (reply != null ? '768 × 1024' : '320 × 568  /  390 × 844') +
              '\nbrowser_take_screenshot  cover.png',
            '2.1 s'
          ],
          [
            'Image',
            '检查标题和屋顶间距',
            'visual_compare  .cover h1  ·  iceland-red-house.jpg',
            '1.3 s'
          ]
        ],
        answer:
          reply != null
            ? '平板可以保留原字号。只在屏幕宽度不超过 360 px 时缩小标题，其他尺寸的排版保持原样。'
            : '在 320 px 的屏幕上，标题离屋顶太近。建议把字号从 56 px 调到 44 px，保留图片焦点和左边距。'
      }
    }
    if (home && b.id === 'b2' && has('tools'))
      return {
        kind: 'build',
        steps: [
          request,
          [
            'SquareTerminal',
            '检查构建记录',
            'read_output  pnpm build\nvite build  ·  42 modules transformed\n✓ built in 2.4s',
            '1.3 s'
          ],
          ['File', '核对构建产物', 'list_files  dist/  ·  index.html  1.48 kB', '0.7 s']
        ],
        answer: '上次构建通过，42 个模块都已编译。调整封面后建议再检查一次手机预览。'
      }
    const summary = context.map((g) => g.name).join('、')
    return {
      kind: 'review',
      steps: [request, ['ListChecks', '整理检查项', 'review  ' + b.role, '1.2 s']],
      answer:
        home && has('notes')
          ? '项目要求保留右下角的小屋，标题放在左下方。建议同时核对窄屏裁切和首屏加载，避免改动影响其他相册。'
          : summary
            ? '已核对本次分享的' +
              summary +
              '。建议仅调整当前页面，先在窄屏下复查，再更新其他页面。'
            : '这次只收到了任务描述。可以在追问时补充相关文件和会话记录。'
    }
  }
  function submit(n, index, immediate = false, delay = 4600) {
    const b = recipient(n)
    if (!b) return
    const s = local(n),
      reply = s.reply
    const job = (s.jobs[index] = {
      id: b.id,
      name: b.name,
      face: b.avatar,
      model: modelTitle(b),
      reply,
      excluded: s.excluded,
      status: immediate ? 'done' : 'running',
      start: Date.now(),
      delay,
      ...plan(b, n, reply)
    })
    delete s.to
    delete s.excluded
    delete s.reply
    state().receipt[n] = b.name + ' · 单次邀请 · 只读'
    return job
  }
  function rows(n, i, text) {
    const job = jobAt(n, i)
    if (!job) return [['你', text]]
    const results = [['你', job.owner ? text : '@' + job.name + ' ' + text]]
    if (job.status === 'done') {
      for (const step of job.steps) results.push(['工具', step[2]])
      results.push([job.name, job.answer])
    }
    return results
  }
  function running(b) {
    return Object.keys(store())
      .filter((n) => Object.values(store()[n].jobs).some((job) => job.id === b.id && active(job)))
      .map(Number)
  }
  function stop(n, id) {
    for (const job of Object.values(store()[n]?.jobs || {})) {
      if (active(job) && (!id || id === job.id)) job.status = 'stopped'
    }
  }
  function clock(job) {
    const time = Math.min(Date.now() - job.start, job.delay)
    return {
      elapsed: Math.max(0, Math.floor(time / 1000)),
      step: Math.min(job.steps.length - 1, Math.floor((time * job.steps.length) / job.delay))
    }
  }
  const valid = (b) => b && !b.disabled && !b.removed && !b.fault
  const showFace = (job) =>
    job.owner ? api.acctIcon(job.acct) : avatar(find(job.id) || { avatar: job.face }, 24)
  function trace(job, i) {
    const busy = active(job)
    const { step, elapsed } = clock(job)
    const steps = busy ? job.steps.slice(0, step + 1) : job.steps
    const title = busy
      ? steps.at(-1)[1]
      : job.kind === 'cover'
        ? '已检查 2 个文件，对比 2 张截图'
        : job.steps.length + ' 次工具调用'
    const total =
      job.duration || job.steps.reduce((v, row) => v + Number.parseFloat(row[3]), 0).toFixed(1)
    return (
      `<div class="fl pi-log">${action('inviteTrace ' + i, (busy ? ic('LoaderCircle', 14, 'spin blue') : ic('ListChecks', 14)) + '<span class="el">' + esc(title) + '</span>' + fill + '<small>' + (busy ? elapsed + ' s' : total + ' s') + '</small>' + ic(job.open ? 'ChevronDown' : 'ChevronRight', 12), 'pi-fold', '查看执行过程')}${busy ? action('inviteStop ' + i, ic('Square', 11), 'ib pi-stop', '停止 ' + job.name + ' 的任务') : ''}</div>` +
      (job.open
        ? `<div class="pi-steps">${steps
            .map(([glyph, label, cmd, t], idx) => {
              const current = busy && idx === step
              return `<div class="pi-step"><div class="fl">${ic(glyph, 14)}${esc(label)}${fill}<small>${current ? '运行中' : t}</small>${ic(current ? 'LoaderCircle' : 'Check', 12, current ? 'spin blue' : 'green')}</div><pre>${esc(cmd)}</pre></div>`
            })
            .join('')}</div>`
        : '')
    )
  }
  function compare() {
    const pick = local().preview
    return `<div class="pi-compare">${['原稿', local().applied ? '已调整' : '建议']
      .map((name, k) =>
        action(
          'inviteView ' + k,
          `<span class="pi-shot">${img('field', 280)}<span>Iceland</span>${ic('ArrowUpRight', 15)}</span><span class="pi-caption fl">${name}${fill}<span>${k ? 44 : 56} px</span></span>`,
          'pi-crop' + (k ? ' suggested' : '') + (pick === k ? ' current' : ''),
          '预览' + name + '排版'
        )
      )
      .join('')}</div>`
  }
  const mainName = () => api.cli(...api.config())
  const coverJob = (job) => ['cover', 'reply'].includes(job.kind)
  function body(job, i) {
    const busy = active(job)
    const who = `<div class="fl pi-by">${showFace(job)}<b class="el">${esc(job.name)}</b><small>${esc(job.model)}</small>${fill}${busy ? '<span class="blue">后台运行</span>' : job.status === 'stopped' ? '<small>已停止</small>' : job.owner ? '' : ic('Check', 13, 'green') + '<small>只读检查完成</small>'}</div>`
    if (job.status === 'stopped')
      return who + action('inviteRetry ' + i, ic('RotateCw', 13) + '重新邀请', 'pi-action')
    const log = trace(job, i)
    if (busy) return who + log
    const answer = `<p>${esc(job.answer)}</p>`
    if (job.owner)
      return (
        who +
        log +
        answer +
        (job.applied
          ? action(
              'inviteView 1',
              ic('Globe', 14) + '查看手机预览' + ic('ArrowUpRight', 12),
              'pi-action'
            ) + action('inviteDiff', ic('FileDiff', 14) + '查看变更', 'pi-action')
          : '')
      )
    const applied = job.used != null
    const primary = applied
      ? ic('CircleCheck', 14, 'green') + '已交给 ' + esc(job.used)
      : ic('CornerDownRight', 14) +
        '交给 ' +
        esc(mainName()) +
        (coverJob(job) && api.config()[3] !== 1 ? ' 调整' : ' 复核')
    return (
      who +
      log +
      answer +
      (job.kind === 'cover' ? compare() : '') +
      `<div class="fl pi-actions">${action('inviteApply ' + i, primary, 'pi-action ' + (applied ? 'pi-sent' : 'pi-primary'), '', applied)}${action('inviteReply ' + i, ic('MessageSquare', 14) + '追问 ' + esc(job.name), 'pi-action', '继续询问 ' + job.name, !valid(find(job.id)))}</div>`
    )
  }
  function message(text, i) {
    const job = jobAt(api.session, i)
    const mention = job && !job.owner ? `<span class="ba-mention">@${esc(job.name)}</span>` : ''
    const quote =
      job?.reply != null
        ? `<div class="pi-quote fl">${ic('CornerDownRight', 13)}${esc(jobAt(api.session, job.reply).name)} 的建议</div>`
        : ''
    return (
      `<div class="question">${mention}<span>${quote}${esc(text)}</span></div>` +
      (job
        ? `<section data-pi="${i}" aria-label="${esc(job.name)} 的回复" class="pi-response ${active(job) ? 'working' : ''}">${body(job, i)}</section>`
        : '')
    )
  }
  function adopt(i) {
    const s = local(),
      job = s.jobs[i]
    if (!job || job.used || job.status !== 'done') return
    const owner = mainName(),
      [acct, model, , permission] = api.config(),
      apply = coverJob(job) && permission !== 1
    job.used = owner
    const text = apply
      ? '按 ' + job.name + ' 的建议调整小屏标题，保留其他尺寸的排版。'
      : '请复核 ' + job.name + ' 的建议，先不要修改文件。'
    const id = api.append(text)
    const steps = apply
      ? [
          [
            'FilePenLine',
            '修改 home.css',
            'apply_patch  src/styles/home.css\n+ @media (max-width: 360px) { .cover h1 { font-size: 44px; } }',
            '0.9 s'
          ],
          [
            'Globe',
            '验证手机预览',
            'browser_resize  320 × 568  /  390 × 844\nbrowser_take_screenshot  cover-after.png',
            '1.2 s'
          ]
        ]
      : [['ListChecks', '复核建议', 'review  ' + job.name + ' · ' + job.answer, '1.1 s']]
    s.jobs[id] = {
      name: owner,
      owner: true,
      acct,
      model: api.info.modelSet[acct][model],
      reply: i,
      steps,
      status: 'done',
      applied: apply,
      answer: apply
        ? '已更新 home.css。320 px 下标题缩至 44 px，小屋完整可见。390 px 和桌面布局保持不变。'
        : '已复核 ' + job.name + ' 的建议，当前未修改文件。' + job.answer
    }
    if (apply) {
      s.applied = true
      s.preview = 1
      if (board !== 'mobile-actions') api.preview('preview')
    }
    scrollEnd = true
  }
  function preview() {
    if (!example()) return ''
    const s = store()[0]
    if (s?.preview == null) return ''
    return `<div class="pi-viewport fl">${ic('Smartphone', 13)}320 px${fill}<div class="ba-seg">${['原稿', s.applied ? '已调整' : '建议'].map((label, i) => `<button type="button" data-ba="inviteView ${i}" aria-pressed="${s.preview === i}">${label}</button>`).join('')}</div>${action('inviteClose', ic('X', 13), 'ib', '退出对比')}</div>`
  }
  function preset(b) {
    if (!['bot-picker', 'bot-participating'].includes(board) && !board.startsWith('bot-invite-'))
      return
    if (!projectFor(api.session) || !valid(b)) return
    api.setDraft(prompt)
    if (board === 'bot-picker') {
      api.setDraft('@ ' + prompt)
      open('switch', { query: '', cursor: 0, at: { start: 0, end: 1 } })
      bots.focus('#draft')
      return
    }
    choose(b)
    if (board === 'bot-participating' || board === 'bot-invite-scope') {
      if (board === 'bot-invite-scope') open('inviteScope')
      else bots.focus('#draft')
      return
    }
    api.setDraft('')
    const runningDemo = ['bot-invite-running', 'bot-invite-trace'].includes(board)
    const index = api.sent(api.session).length,
      job = submit(api.session, index, !runningDemo, 16500)
    api.append(prompt)
    if (board === 'bot-invite-running' && valid(find('b2'))) {
      choose(find('b2'))
      job.start -= 9300
      const check = submit(api.session, api.sent(api.session).length, false, 12800)
      check.start -= 5100
      api.append('同时帮我核对上次构建的输出。')
    }
    if (board === 'bot-invite-trace') {
      job.open = true
      job.start -= 9000
    }
    if (board === 'bot-invite-reply') {
      choose(b, index)
      api.setDraft(followup)
      bots.focus('#draft')
    }
    if (board === 'bot-invite-applied') adopt(index)
    scrollEnd = true
  }
  function handle(op, arg) {
    const i = Number(arg)
    if (!['switch', 'join', 'leave', 'inviteScope', 'inviteGroup', 'inviteFile'].includes(op))
      bots.overlay(null)
    if (op === 'switch') {
      if (picker()) bots.overlay(null)
      else {
        open('switch', { query: '', cursor: 0 })
        bots.focus('#pi-search')
      }
    } else if (op === 'join') {
      const b = find(arg)
      if (!valid(b)) open('repair', { id: arg })
      else {
        replaceToken()
        choose(b)
        bots.focus('#draft')
      }
    } else if (op === 'leave') {
      choose()
      bots.focus('#draft')
    } else if (op === 'inviteFile') {
      replaceToken(arg ? '@' + arg + ' ' : '')
      bots.overlay(null)
      if (!arg) api.preview('files')
      bots.focus('#draft')
    } else if (op === 'inviteScope') {
      if (bots.layer?.type === 'inviteScope') {
        bots.overlay(null)
        bots.focus('#draft')
      } else open('inviteScope')
    } else if (op === 'inviteGroup') {
      const s = local()
      s.excluded = s.excluded.includes(arg)
        ? s.excluded.filter((k) => k !== arg)
        : s.excluded.concat(arg)
    } else if (op === 'inviteView') {
      local().preview = i
      api.preview('preview')
    } else if (op === 'inviteDiff') api.preview('diff')
    else if (op === 'inviteClose') delete local().preview
    else if (op === 'inviteStopBot') {
      const [n, id] = arg.split(':')
      stop(+n, id)
    } else {
      const job = local().jobs[i]
      if (op === 'inviteTrace') job.open = !job.open
      if (op === 'inviteStop') job.status = 'stopped'
      if (op === 'inviteApply') adopt(i)
      if (op === 'inviteReply' || op === 'inviteRetry') {
        const b = find(job.id)
        if (!valid(b)) return toast('该 Bot 当前不可用')
        choose(b, op === 'inviteReply' ? i : job.reply)
        if (op === 'inviteRetry') {
          local().excluded = job.excluded || []
          if (!api.draft()) api.setDraft(api.sent(api.session)[i])
        }
        bots.focus('#draft')
      }
      if (op === 'inviteTrace' || op === 'inviteStop') scrollEnd = atEnd()
    }
  }
  function atEnd() {
    const el = $('.messages')
    return el && el.scrollHeight - el.clientHeight - el.scrollTop < 35
  }
  function tick() {
    const keepEnd = atEnd()
    let pending = false,
      done = false
    for (const host of Object.values(api.data.botCenter || {})) {
      for (const [n, s] of Object.entries(host.invites || {})) {
        for (const [id, job] of Object.entries(s.jobs)) {
          if (!active(job)) continue
          const finished = Date.now() - job.start >= job.delay
          if (finished) {
            job.status = 'done'
            job.duration = (job.delay / 1000).toFixed(1)
            done = true
          } else pending = true
          if (host !== state() || +n !== api.session) continue
          const el = $('[data-pi="' + id + '"]')
          if (!el) continue
          el.classList.toggle('working', !finished)
          const mark = clock(job)
          const frame = mark.elapsed + '-' + mark.step
          if (finished || frame !== el.dataset.frame) {
            el.dataset.frame = frame
            el.innerHTML = body(job, +id)
          }
        }
      }
    }
    if (keepEnd && $('.messages')) $('.messages').scrollTop = $('.messages').scrollHeight
    if (done) {
      for (const b of list()) {
        const status = $('.ba-rail[data-agent="' + b.id + '"] .ba-state')
        if (!status) continue
        status.innerHTML = bots.indicator(b)
        status.title = b.name + ' · ' + status.textContent
        status.setAttribute('aria-label', status.title)
      }
      api.save()
    }
    if (pending) timer = setTimeout(tick, 450)
  }
  function after() {
    if (scrollEnd && $('.messages')) {
      $('.messages').scrollTop = $('.messages').scrollHeight
      scrollEnd = false
    }
    clearTimeout(timer)
    if (
      Object.values(api.data.botCenter || {}).some((h) =>
        Object.values(h.invites || {}).some((s) => Object.values(s.jobs).some(active))
      )
    )
      timer = setTimeout(tick, 280)
  }
  return {
    recipient,
    rows,
    preset,
    menu,
    scope,
    handle,
    keydown,
    input,
    address,
    message,
    submit,
    running,
    stop,
    after,
    choose,
    preview,
    proposed: () => example() && store()[0]?.preview === 1,
    applied: (n = api.session) => !api.host && n === 0 && store()[n]?.applied,
    sharedSize: (n) =>
      2 +
      picked(n).reduce(
        (sum, g) => sum + ({ files: 8, tools: 10, notes: 1, messages: 5 }[g.id] || 1),
        0
      ),
    available: (n) => !!projectFor(n)
  }
}

function createBrowserSession(api) {
  const { ic, img, btn, ib, fill, line, esc, nativeAvatar, board } = api
  const sources = () => [
    ['Chrome', '个人', 'Linlang'],
    ['Chrome', '工作', 'Studio'],
    [api.host === 2 ? 'Edge' : 'Safari', '默认', 'Linlang']
  ]
  const sessions = new Map()
  const domain = () => (api.host ? 'studio.fieldnotes.example' : 'localhost:5173')
  const demo = () => (board.startsWith('browser-') || api.data.verification) && api.key === '1-0'
  function state() {
    const key = api.key + '/' + domain()
    if (!sessions.has(key)) {
      const expired = demo() && board === 'browser-expired'
      sessions.set(key, {
        current: demo() && ['browser-ready', 'browser-resumed'].includes(board) ? 0 : -1,
        check: demo()
          ? { 'browser-control': 'wait', 'browser-manual': 'manual', 'browser-resumed': 'done' }[
              board
            ] || (api.data.verification ? 'wait' : '')
          : '',
        selected: expired ? -1 : 0,
        expired,
        drafts: demo()
      })
    }
    return sessions.get(key)
  }
  const ready = () => state().current >= 0
  const available = (i) => !!sources()[i]?.[2] && !(i === 0 && state().expired)
  const identity = (i) => sources()[i][2]
  const browserIcon = (i) => {
    if (i === 2)
      return api.host === 2
        ? ic('Globe', 18, 'blue')
        : `<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" fill="var(--blue)" />
        <circle cx="10" cy="10" r="7" stroke="var(--bg)" opacity=".6" stroke-dasharray="1 2" fill="none" />
        <path d="M5 15 8.5 8.5 11.5 11.5Z" fill="var(--bg)" /><path d="M15 5 8.5 8.5 11.5 11.5Z" fill="var(--red)" />
      </svg>`
    return `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="var(--red)" d="M3.34 7A10 10 0 0 1 20.66 7H12L7.67 14.5Z"/>
      <path fill="var(--green)" d="M3.34 7A10 10 0 0 0 12 22L16.33 14.5H7.67Z"/>
      <path fill="var(--orange)" d="M20.66 7A10 10 0 0 1 12 22L16.33 14.5 12 7Z"/>
      <circle cx="12" cy="12" r="4.5" fill="var(--blue)" stroke="var(--pop)" stroke-width="1.5"/>
    </svg>`
  }
  function picker() {
    const s = state()
    const options = sources()
      .map(([browser, profile, name], i) => {
        const enabled = available(i)
        const selected = i === s.selected
        const note = !name ? '未登录' : enabled ? name : '已过期'
        return `<button type="button" class="mi bs-source ${selected ? 'sel' : ''}" data-act="browser:pick:${i}" aria-pressed="${selected}" ${enabled ? '' : 'disabled'}>
        ${browserIcon(i)}<b>${browser}</b><span>${profile}</span>${fill}<small>${note}</small>${selected ? ic('Check', 14, 'blue') : '<i></i>'}
      </button>`
      })
      .join('')
    const warn = s.expired && !available(s.selected)
    const hint = warn
      ? 'Chrome 个人账户已过期。可换用 Safari，或在 Chrome 登录后重新检测。'
      : '只导入本站的 Cookie，供当前会话使用。Agent 看不到 Cookie 内容。'
    const label = ready() ? '确认切换' : demo() ? '导入并继续' : '导入登录态'
    return `<div class="bs-origin fl">${ic(api.host === 1 ? 'Laptop' : 'Monitor', 13)}${esc(api.device)} 上的浏览器${fill}${btn('browser:retry', ic('RefreshCcw', 13), 'ib', '重新检测登录态')}</div>
      ${options}
      <div class="bs-hint ${warn ? 'orange' : ''}">${ic(warn ? 'CircleAlert' : 'ShieldCheck', 14)}<span>${hint}</span></div>
      ${line}<div class="bs-actions fl">${fill}${btn(ready() ? 'pop:browser' : 'browser:close', '取消', 'quiet')}
        <button type="button" class="contrast" data-act="browser:import" ${!available(s.selected) || s.selected === s.current ? 'disabled' : ''}>${label}</button>
      </div>`
  }
  function manage() {
    const i = state().current
    const [browser, profile, name] = sources()[i]
    return `<div class="bs-account fl">${browserIcon(i)}<b>${browser} · ${profile}</b>${fill}${name}</div>
      <div class="bs-meta fl">执行设备${fill}<span>${esc(api.device)}</span></div>
      <div class="bs-meta fl">使用范围${fill}<span>仅本站 · 当前会话</span></div>
      ${line}<div class="bs-actions fl">${btn('browser:remove', ic('CircleSlash', 14) + '移除登录态', 'bs-remove red')}${fill}${btn('browser:change', '切换账户', 'quiet')}</div>`
  }
  function popup(pop) {
    if (['wait', 'manual'].includes(state().check)) return ''
    const active = ready() && pop !== 'browser-pick'
    const title = active ? '已导入登录态' : ready() ? '切换登录账户' : '导入登录态'
    return `<section role="dialog" aria-label="${title}" class="pop bs-pop">
      <div class="bs-top fl">${ic(active ? 'ShieldCheck' : 'LockKeyhole', 16, active ? 'green' : 'sub')}<b>${title}</b>${fill}${ib('browser:close', 'X', '关闭登录态面板', 14)}</div>
      <div class="bs-domain fl">${domain()}</div>${line}
      ${active ? manage() : picker()}
    </section>`
  }
  function toolbar(pop, phone, inspect) {
    const opened = pop === 'browser' || pop === 'browser-pick'
    const imported = ready()
    const drafts = state().drafts
    const url = domain() + (drafts ? '/drafts' : '')
    const label = imported ? '管理登录态' : '导入登录态'
    return `<div class="urlbar fl">
      ${drafts && !demo() ? ib('browser:back', 'ArrowLeft', '返回预览', 14) : ''}${ib('reload', 'RotateCw', '刷新页面', 14)}
      <div class="url fl">${ic('Globe', 13, 'mut')}<span class="el">${url}</span>${fill}${ic('ExternalLink', 12, 'mut')}</div>
      ${['wait', 'manual'].includes(state().check) ? ic('LockKeyhole', 15, 'orange') : ib('pop:browser', imported ? 'ShieldCheck' : 'LockKeyhole', label, 16, 'bs-trigger ' + (imported ? 'green ' : '') + (opened ? 'sel' : ''))}
      ${drafts ? '' : ib('inspect', 'MousePointerClick', '选择元素', 15, inspect ? 'sel' : '')}
      ${ib('phone', phone ? 'Monitor' : 'Smartphone', '切换手机预览', 15, phone ? 'sel' : '')}
      ${opened ? popup(pop) : ''}
    </div>`
  }
  function drafts(mark, phone) {
    const s = state()
    const verify = s.check === 'wait' || s.check === 'manual'
    const manual = s.check === 'manual'
    const logged = ready()
    const list = s.current === 1 ? ['Studio selects'] : ['South Coast', 'Red House', 'Green Valley']
    const content = verify
      ? `<div class="bs-locked nx-verify">
      ${ic(manual ? 'Smartphone' : 'LockKeyhole', 22)}
      <b>${manual ? '请在手机上确认登录' : '需要二次验证'}</b>
      <span>${manual ? 'Field Notes · MacBook Pro' : '使用已绑定的设备确认身份'}</span>
      ${manual ? btn('browser:verify', '模拟设备确认' + ic('Check', 14), 'nx-approve') : btn('browser:manual', '接管浏览器' + ic('MousePointerClick', 14), 'nx-approve')}
      </div>`
      : logged
        ? `<div class="bs-library">
      <div class="fl"><b>草稿箱</b>${fill}<span>${list.length} 篇</span></div>
      ${list.map((title, i) => `<div class="bs-entry fl"><div class="bs-thumb">${img('field', 56)}</div><b>${title}</b>${fill}<span>12 月 ${21 - i} 日</span></div>`).join('')}</div>`
        : `<div class="bs-locked">${ic('LockKeyhole', 20)}<b>登录后查看草稿</b><span>仅账户本人可见</span></div>`
    const control = `<div class="bs-needed fl">${ic(manual ? 'MousePointerClick' : 'Pause', 14, 'orange')}${manual ? '你正在接管 · Agent 已暂停' : '等待你验证身份'}${fill}${manual ? btn('browser:wait', '退出接管', 'quiet') : btn('browser:manual', '接管', 'quiet')}</div>`
    return `${verify ? control : logged ? '' : `<div class="bs-needed fl">${ic('LockKeyhole', 14, 'mut')}${s.expired ? '本站登录已过期' : '此页面需要登录'}${fill}${btn('pop:browser', s.expired ? '重新导入' : '导入登录态', 'quiet')}</div>`}
      <div class="webview ${phone ? 'narrow' : ''}" data-scroll="studio-${api.key}"><div class="site bs-studio">
        <div class="sitebrand fl">${mark}<b>Field Notes</b>${fill}${logged ? `<span class="bs-name">${identity(s.current)}</span>` : ic('UserRound', 17)}</div>
        <div class="hero">${img('field', 500)}<div class="herotext"><div>FIELD JOURNAL &nbsp; / &nbsp; PRIVATE</div><h2>Iceland</h2></div></div>
        ${content}</div></div>`
  }
  function task() {
    const s = state()
    const verify = s.check === 'wait' || s.check === 'manual'
    const manual = s.check === 'manual'
    const status = verify
      ? manual
        ? '由你操作'
        : '等待接管'
      : ready()
        ? '已读取草稿箱'
        : s.expired
          ? '登录已过期'
          : '等待登录'
    const request = s.expired
      ? 'Chrome 个人账户的登录已过期。换用仍在登录的账户后，我会继续检查草稿箱。'
      : '草稿箱需要登录。可以使用这台 MacBook Pro 上已登录的账户，授权后我会继续查看。'
    const result =
      s.current === 1
        ? '工作账户有 1 篇未发布的草稿，标题是 Studio selects。'
        : '有 3 篇未发布的草稿，分别是 South Coast、Red House 和 Green Valley。'
    return `<div class="question">帮我看看 Field Notes 里有哪些摄影集还没发布。</div>
      <div class="author fl">${nativeAvatar()}<b>Codex</b><small>10:42</small></div>
      <div class="bs-trace fl">${ic('Globe', 14)}<span class="el">${domain()}/drafts</span>${fill}<span class="fl ${ready() ? 'green' : 'orange'}">${ic(ready() ? 'CircleCheck' : 'LockKeyhole', 13)}${status}</span></div>
      ${
        verify
          ? `<p>网站需要二次验证，我已暂停操作。验证通过后会自动继续读取草稿。</p>
        ${btn(manual ? 'browser:show' : 'browser:manual', ic('MousePointerClick', 14) + (manual ? '查看验证页' : '接管浏览器'), 'quiet bs-continue')}`
          : `${s.check === 'done' ? `<div class="nx-inline fl green">${ic('CheckCheck', 14)}本人验证已通过 · Agent 已自动继续</div>` : ''}
      <p>${ready() ? result : request}</p>
      ${btn('browser:open', ic(ready() ? 'Globe' : 'LockKeyhole', 14) + (ready() ? '查看草稿箱' : '导入登录态') + ic('ArrowUpRight', 13), 'quiet bs-continue')}`
      }`
  }
  function action(command, index) {
    const s = state()
    if (['wait', 'manual'].includes(s.check)) {
      if (command === 'manual' || command === 'wait') s.check = command
      if (command === 'verify' && s.check === 'manual') {
        s.check = 'done'
        s.current = 0
        api.data.verification = false
        api.toast('已交还 Agent，继续检查草稿箱')
      }
      api.open()
      return ''
    }
    switch (command) {
      case 'pick':
        if (available(index)) s.selected = index
        return 'browser-pick'
      case 'change':
        s.selected = s.current
        return 'browser-pick'
      case 'retry':
        api.toast(s.expired ? 'Chrome 个人账户仍需重新登录' : '已重新检测本站的登录态')
        return 'browser-pick'
      case 'import':
        if (available(s.selected)) {
          s.current = s.selected
          api.toast(demo() ? '已导入登录态，正在查看草稿' : '已为本站导入登录态')
        }
        break
      case 'remove':
        s.check = ''
        s.current = -1
        s.selected = s.expired ? -1 : 0
        api.toast('已移除本站登录态，原浏览器保持登录')
        break
      case 'open':
        api.open()
        return ready() ? '' : 'browser'
      case 'drafts':
      case 'back':
        s.drafts = command === 'drafts'
        break
    }
    return ''
  }
  return { toolbar, drafts, action, demo, task, isDrafts: () => state().drafts, ready }
}

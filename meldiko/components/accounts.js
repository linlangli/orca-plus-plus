;(({
  page: i,
  $,
  all,
  state,
  info,
  prefs,
  model,
  label,
  txt,
  fmt,
  paint,
  notify,
  hooks,
  events,
  choose,
  position,
  close,
  popup,
  option,
  hide,
  jump,
  bars,
  spark,
  getFlag
}) => {
  const current = () => state.account ?? 1
  function set(changes) {
    let p = Object.assign(prefs(), changes)
    let { base, aliases, policy, prefs: rows } = p
    state.accounts = { base, prefs: rows, aliases, policy }
    state.models ??= {}
    for (let n of [26, 30, 59]) {
      state.models[n] = base.slice()
    }
    paint()
  }
  const setDefault = (j) => set({ base: [j, ...prefs().prefs[j]] })
  function draw() {
    const p = prefs(),
      j = current(),
      d = p.base[0],
      period = state.accountPeriod ?? 1,
      z = info.stat({ ...p, period })
    $('[data-cmd=range]').firstChild.nodeValue = `近 ${z.n} 天 Tokens`
    txt('#total', fmt(z.total))
    txt('#sent', fmt(z.input))
    txt('#received', fmt(z.total - z.input))
    txt('#policy', info.modes[p.policy])
    let provider = i === 28 ? (state.provider ?? 0) : j
    all('.choice-brand').forEach((el, index) => (el.hidden = provider !== index))
    txt('#connect', `连接 ${['ChatGPT', 'Claude', 'Antigravity'][provider]}`)
    all('.account').forEach((el, k) => {
      let title = p.aliases[k],
        name = $('.acct-name', el),
        [m, l] = p.prefs[k],
        trend = z.ar.find((v) => v.id === k)
      el.classList.toggle('active', j === k && [26, 61, 62].includes(i))
      txt(`#alias${k}`, title)
      $('.pill', name).hidden = d !== k
      name.setAttribute('aria-label', `管理${title}${title.endsWith('账户') ? '' : '账户'}`)
      $('.tiny', el).setAttribute(
        'aria-label',
        title + (title.endsWith('账户') ? '操作' : '账户操作')
      )
      $('.balance', el).setAttribute('aria-label', `查看${title}额度`)
      txt($('.acct-model b', el), model(k, m))
      txt(
        $('.acct-model small', el),
        `${k === 3 && m ? 'Claude Code' : info.tools[k]} · ${info.levels[l]}`
      )
      txt($('.acct-trend span', el), fmt(trend.total))
      spark($('.spark', el), trend.days)
    })
    for (let group of ['.executor', '.runner']) {
      all(group).forEach((el, k) => {
        let flag = getFlag(info.tools[k] + ' 可用'),
          n = $('.dot', el)
        txt(n, flag ? '可用' : '停用')
        n.className = 'dot ' + (flag ? 'green' : 'gray')
      })
    }
    const a = p.aliases[j],
      [m, l] = p.prefs[j]
    if (i === 30) {
      const [k, m] = p.base
      const demo = $('#route-demo')
      demo.replaceChildren()
      for (let [t, v] of [
        ['账户', p.aliases[k]],
        ['模型', model(k, m)],
        ['执行器', k === 3 && m ? 'Claude Code' : info.tools[k]]
      ]) {
        let n = document.createElement('div'),
          h = document.createElement('small'),
          v1 = document.createElement('b')
        txt(h, t)
        txt(v1, v)
        n.append(h, v1)
        demo.append(n)
      }
    }
    if (i === 29) {
      $('#relay-name').value = p.aliases[3]
      if (state.url) {
        $('#url').value = state.url
      }
    }
    if (![26, 61, 62].includes(i)) {
      return
    }
    if (i === 62) {
      $('.actions').style.top = `${183 + 56 * j}px`
      txt('.set-default span', j === d ? '默认账户' : '设为默认账户')
    }
    txt('#alias', `${a} · ${info.plans[j]}`)
    txt('#plan', j === 3 && state.url ? state.url : info.emails[j])
    let b = txt('[data-cmd=choose]', j === d ? '默认账户' : '设为默认账户')
    b.disabled = d === j
    b.setAttribute('aria-label', b.textContent)
    let t = z.ar.find((v) => v.id === j)
    txt('#quantity', fmt(t.total))
    txt('#duration', `近 ${z.n} 天 Tokens`)
    txt('#in', fmt(t.sent))
    txt('#out', fmt(t.out))
    txt('#share', `${((100 * t.total) / z.total).toFixed(1)}%`)
    bars($('.trend'), t.days)
    all('.quota').forEach((n, k) => {
      n.hidden = !!k && j === 3
      txt(n.children[0], k ? (j === 2 ? 'Claude' : '本周') : info.buckets[j])
      txt(n.children[1], (k ? info.altReset : info.resets)[j])
      txt(n.children[2], (k ? info.altQuota : info.quota)[j])
      n.children[2].className = `pill ${j === 3 ? '' : (k ? j === 2 : j === 1) ? 'orange' : 'green'}`
    })
    for (let [sel, val] of [
      ['[data-cmd=rename]', a],
      ['[data-cmd=model]', `${model(j, m)} · ${info.levels[l]}`],
      ['aside [data-go="28"]', j === 3 ? 'OpenAI 兼容' : '重新授权']
    ]) {
      let n = $(sel)
      $('.trail', n).firstChild.nodeValue = val
      if (sel.includes('aside')) {
        let l = j === 3 ? '连接配置' : '登录授权'
        txt($('b', n), l)
        n.setAttribute('aria-label', j === 3 ? l : val)
      }
    }
  }
  hooks.push(draw)
  function configure(b, j, m, l) {
    let p = popup(b, 260)
    info.modelSet[j].forEach((v, k) =>
      option(p, v, () => configure(b, j, k, l), k === m ? 'chosen' : '')
    )
    let tabs = document.createElement('div')
    tabs.className = 'tabs'
    p.append(tabs)
    info.levels.forEach((v, k) =>
      option(tabs, v, () => configure(b, j, m, k)).setAttribute('aria-pressed', k === l)
    )
    option(
      p,
      '应用',
      () => {
        let { prefs: rows, base } = prefs()
        rows[j] = [m, l]
        close()
        set({ prefs: rows, base: base[0] === j ? [j, m, l] : base })
      },
      'btn main'
    )
    position(p, b)
  }
  events.push(({ a, t, b, e, l }) => {
    const p = prefs(),
      row = b.closest('.account')
    if (row) {
      state.account = +row.dataset.index
    }
    let j = current()
    if (t === 63 || (t === 55 && !b.dataset.setting)) {
      state.stats = {
        period: state.accountPeriod ?? 1,
        filter: t === 63 ? [0, j] : null,
        page: 0,
        sort: 0,
        descending: true
      }
    }
    if (a === 'range') {
      choose(b, ['近 7 天', '近 30 天'], state.accountPeriod ?? 1, (k) => {
        state.accountPeriod = k
        draw()
      })
    }
    if (a === 'choose' || b.classList.contains('set-default')) {
      setDefault(j)
      notify('已更新新会话默认账户')
    }
    if (a === 'policy') {
      choose(b, info.modes, p.policy, (k) => set({ policy: k }), 215)
    }
    if (a === 'model') {
      configure(b, j, ...p.prefs[j])
    }
    if (a === 'rename') {
      let box = popup(b, 260),
        input = document.createElement('input')
      input.setAttribute('aria-label', '输入账户名称')
      input.value = p.aliases[j]
      input.maxLength = 8
      box.append(input)
      let ok = option(
        box,
        '保存',
        () => {
          let v = input.value.trim()
          if (!v || p.aliases.some((t, k) => k !== j && t === v)) {
            return notify('请使用不重复的账户名称')
          }
          p.aliases[j] = v
          close()
          set(p)
        },
        'btn main'
      )
      position(box, b)
      input.focus()
      input.select()
      input.onkeydown = (ev) => {
        if (ev.key === 'Enter') {
          ok.click()
        }
      }
    }
    if (b.classList.contains('provider')) {
      state.provider = +b.dataset.index
      state.reauth = false
    }
    if (a === 'browser') {
      notify('等待浏览器授权 · 模拟连接')
    }
    if (a === 'test') {
      notify('已检测到 2 个模型 · 模拟连接')
    }
    if (a === 'toggle') {
      draw()
    }
    if (b.matches('aside [data-go="28"]') && i !== 27) {
      state.reauth = true
      state.provider = j
      if (j === 3) {
        jump(e, 'relay')
      }
    }
    if (i === 29 && l === '保存账户') {
      let v = $('#relay-name').value.trim()
      if (!v || !$('#url').value.trim()) {
        e.preventDefault()
        return notify('请填写名称和 API 地址')
      }
      p.aliases[3] = v.slice(0, 8)
      state.url = $('#url').value
      set(p)
    }
    if ([28, 29].includes(i) && t === 26 && state.reauth && !b.dataset.setting) {
      state.reauth = false
      jump(e, 'manage')
    }
  })
})(ui)

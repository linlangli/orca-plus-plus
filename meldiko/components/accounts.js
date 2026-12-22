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
  const official = ['ChatGPT', 'Claude', 'Antigravity']
  const brandOf = (j) => info.brands[j]
  const protocolOf = (j) => state.sources?.[j]?.protocol ?? 0
  const custom = (j) => brandOf(j) === 3
  let formKey,
    testing,
    picked = new Set(),
    candidates = []
  function nextName(base) {
    const names = prefs().aliases
    let value = base,
      index = 2
    while (names.includes(value)) value = base + ' ' + index++
    return value
  }
  function problem(message = '', target) {
    const box = $('.source-error')
    box.hidden = !message
    txt(box, message)
    if (target) $(target).focus()
    return false
  }
  function renderModels() {
    const box = $('#source-models')
    box.replaceChildren()
    txt('#model-count', candidates.length ? picked.size + ' / ' + candidates.length : '')
    txt('[data-cmd=test] span', testing ? '检测中…' : candidates.length ? '重新检测' : '检测模型')
    $('[data-cmd=test]').disabled = !!testing
    for (const name of candidates) {
      const label = document.createElement('label')
      const check = document.createElement('input')
      check.type = 'checkbox'
      check.checked = picked.has(name)
      check.onchange = () => {
        if (check.checked) picked.add(name)
        else picked.delete(name)
        txt('#model-count', picked.size + ' / ' + candidates.length)
        problem()
      }
      const title = document.createElement('span')
      title.textContent = title.title = name
      const cli = document.createElement('small')
      cli.className = 'pill'
      cli.textContent = info.tools[info.engine(name, $('#protocol').selectedIndex)]
      label.append(check, title, cli)
      box.append(label)
    }
  }
  function resetModels(list = [], message = '可检测模型，也可以手动添加。') {
    clearTimeout(testing)
    testing = null
    candidates = [...list]
    picked = new Set(list)
    txt('#source-status', message)
    problem()
    renderModels()
  }
  function detected() {
    return [['GPT-6.3 Astra', 'Claude Sonnet', 'Gemini Pro'], info.modelSet[1], info.modelSet[2]][
      $('#protocol').selectedIndex
    ]
  }
  function demo() {
    $('#relay-name').value = nextName('研发网关')
    $('#protocol').selectedIndex = 0
    $('#url').value = 'https://gateway.example.com/v1'
    $('#secret').value = 'demo-only'
    resetModels(detected(), '模拟连接成功 · 选中的模型将显示在工作台')
  }
  function initForm() {
    if (i !== 28 && i !== 29) return
    const id = state.reauth ? current() : null
    const key = [id, state.provider, state.reauth].join('/')
    if (key === formKey) return
    formKey = key
    problem()
    if (i === 28) {
      const input = $('#official-name')
      input.value = id == null ? nextName(official[state.provider ?? 0]) : prefs().aliases[id]
      input.disabled = id != null
      return
    }
    const existing = state.sources?.[id]
    txt('#source-title', id == null ? '添加供应商' : '编辑供应商')
    $('#relay-name').value = id == null ? '' : prefs().aliases[id]
    $('#url').value = id == null ? '' : existing?.url || 'https://relay.example.com/v1'
    $('#protocol').selectedIndex = existing?.protocol ?? 0
    $('#secret').value = ''
    $('#secret').placeholder = id == null ? '仅作演示，请勿输入真实密钥' : '留空保留原密钥'
    $('[data-cmd=example]').hidden = id != null
    if (id != null) resetModels(info.modelSet[id], '已选模型可在工作台使用')
    else if (state.provider == null) demo()
    else resetModels()
  }
  if (i === 29) {
    for (const sel of ['#url', '#secret', '#protocol'])
      $(sel).addEventListener('input', () => resetModels())
    $('#model-id').onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        addModel()
      }
    }
  }
  function validateEndpoint() {
    const value = $('#url').value.trim()
    let url
    try {
      url = new URL(value)
    } catch {
      return problem('请填写完整的 API 地址。', '#url')
    }
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return problem('请填写不含密钥和查询参数的 HTTP 或 HTTPS 地址。', '#url')
    if (
      !$('#secret').value.trim() &&
      (!state.reauth ||
        value !== (state.sources?.[current()]?.url || 'https://relay.example.com/v1'))
    )
      return problem('请填写示例密钥。', '#secret')
    return true
  }
  function detect() {
    if (!validateEndpoint()) return
    problem()
    txt('#source-status', '正在模拟检测…')
    testing = setTimeout(() => {
      testing = null
      const next = detected()
      next.forEach((name) => {
        if (!candidates.includes(name)) {
          candidates.push(name)
          picked.add(name)
        }
      })
      renderModels()
      txt('#source-status', '模拟检测完成 · 发现 ' + next.length + ' 个模型')
    }, 450)
    renderModels()
  }
  function addModel() {
    const field = $('#model-id'),
      name = field.value.trim()
    if (!/^[\w][\w.:/@+-]*$/.test(name))
      return problem('请输入模型 ID，例如 team/claude-sonnet。', '#model-id')
    if (picked.has(name)) return problem('该模型已添加。', '#model-id')
    if (!candidates.includes(name)) candidates.push(name)
    picked.add(name)
    field.value = ''
    problem()
    renderModels()
    $('#source-models').scrollTop = $('#source-models').scrollHeight
    txt('#source-status', '已添加模型 · 保存后可在工作台选用')
  }
  function saveAccount() {
    const p = prefs(),
      editing = state.reauth,
      j = editing ? current() : p.aliases.length
    const input = i === 28 ? '#official-name' : '#relay-name'
    const title = $(input).value.trim()
    if (!title || p.aliases.some((t, k) => k !== j && t === title))
      return problem('请填写不重复的名称。', input)
    if (i === 28 && editing) return true
    const brand = i === 28 ? (state.provider ?? 0) : 3
    let source
    if (brand === 3) {
      if (testing) return problem('正在检测模型，请稍候。')
      if (!validateEndpoint()) return false
      if ($('#model-id').value.trim()) addModel()
      if ($('#model-id').value.trim()) return false
      if (!picked.size) return problem('请检测或手动添加至少一个模型。', '#model-id')
      const models = candidates.filter((name) => picked.has(name))
      source = {
        brand,
        models,
        url: $('#url').value.trim(),
        protocol: $('#protocol').selectedIndex
      }
      if (editing) remap(j, models, p)
    } else source = { brand, email: 'demo' + (j + 1) + '@example.com' }
    ;(state.sources ??= {})[j] = source
    state.account = j
    if (!editing) state.justLinked = j
    p.aliases[j] = title
    p.prefs[j] ??= [0, brand === 0 ? 2 : 1]
    set(p)
    return true
  }
  function remap(j, models, p) {
    const previous = info.modelSet[j]
    const selected = (idx) => Math.max(0, models.indexOf(previous[idx]))
    const update = (a) => {
      if (a?.[0] === j) a[1] = selected(a[1])
    }
    p.prefs[j][0] = selected(p.prefs[j][0])
    update(p.base)
    update(state.pick)
    for (const d of [state.desk, ...Object.values(state.desk?.st || {})]) {
      if (d?.account === j) d.model = selected(d.model)
    }
    for (const host of Object.values(state.botCenter || {})) {
      host.entries.forEach((bot) => update(bot.model))
      Object.values(host.config).forEach(update)
    }
  }
  function syncRows(p) {
    const table = $('.acct-table')
    const rows = all('.account', table)
    for (let k = rows.length; k < p.aliases.length; k++) {
      const copy = rows[brandOf(k)].cloneNode(true)
      copy.dataset.index = k
      $('.acct-name b span', copy).id = 'alias' + k
      copy.hidden = false
      table.append(copy)
    }
    txt('.acct-metrics .value strong', p.aliases.length)
    if (i === 26 && !$('.source-label', table)) {
      const cell = document.createElement('span')
      cell.className = 'source-label'
      cell.textContent = '接入方式'
      $('.label', table).children[0].after(cell)
    }
  }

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
    if ($('.acct-table')) syncRows(p)
    if (i === 26 && state.justLinked != null) {
      const k = state.justLinked
      const receipt = $('.source-receipt')
      receipt.hidden = false
      txt(
        $('span', receipt),
        '已添加 ' + p.aliases[k] + ' · ' + info.modelSet[k].length + ' 个可用模型'
      )
      $('[data-cmd=try-account]', receipt).dataset.index = k
      delete state.justLinked
    }
    initForm()
    const provider = i === 28 ? (state.provider ?? 0) : brandOf(j)
    all('.choice-brand').forEach((el, index) => (el.hidden = provider !== index))
    txt('#connect', `连接 ${['ChatGPT', 'Claude', 'Antigravity'][provider]}`)
    all('.acct-table .account').forEach((el, k) => {
      let title = p.aliases[k],
        name = $('.acct-name', el),
        [m, l] = p.prefs[k],
        trend = z.ar.find((v) => v.id === k)
      const api = custom(k)
      el.dataset.kind = api ? 'api' : 'official'
      const kind = api ? info.protocols[protocolOf(k)] : '官方账号'
      const subtitle = api
        ? i === 26
          ? info.emails[k].replace(/^https?:\/\//, '').split('/')[0]
          : kind
        : info.plans[k]
      txt($('small', name), subtitle).title = subtitle
      if (i === 26) {
        const tag = $('.source-kind', el) || document.createElement('span')
        tag.className = 'source-kind'
        tag.textContent = kind
        name.after(tag)
      }
      if (k >= 4) {
        txt($('.balance .pill', el), info.quota[k]).className = 'pill'
        txt($('.balance small', el), info.resets[k])
      }
      $('.acct-model', el).setAttribute('aria-label', '配置' + title + '模型')
      $('.acct-trend', el).setAttribute('aria-label', '分析' + title + '用量')
      el.classList.toggle('active', j === k && [26, 61, 62].includes(i))
      txt(`#alias${k}`, title)
      $('.pill', name).hidden = d !== k
      name.setAttribute('aria-label', `管理${title}${title.endsWith('账户') ? '' : '账户'}`)
      $('.tiny', el).setAttribute(
        'aria-label',
        title + (title.endsWith('账户') ? '操作' : '账户操作')
      )
      $('.balance', el).setAttribute('aria-label', `查看${title}额度`)
      txt($('.acct-model b', el), model(k, m)).title = model(k, m)
      txt($('.acct-model small', el), `${info.cli(k, m)} · ${info.levels[l]}`)
      txt($('.acct-trend span', el), fmt(trend?.total ?? 0))
      $('.spark', el).style.visibility = trend ? 'visible' : 'hidden'
      if (trend) spark($('.spark', el), trend.days)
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
        ['执行器', info.cli(k, m)]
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
    if (![26, 61, 62].includes(i)) {
      return
    }
    if (i === 62) {
      $('.actions').style.top = `${Math.min(720, 183 + 56 * j)}px`
      txt('.set-default span', j === d ? '默认账户' : '设为默认账户')
    }
    txt('#alias', `${a} · ${info.plans[j]}`)
    txt('#plan', info.emails[j])
    let b = txt('[data-cmd=choose]', j === d ? '默认账户' : '设为默认账户')
    b.disabled = d === j
    b.setAttribute('aria-label', b.textContent)
    let t = z.ar.find((v) => v.id === j) ?? { total: 0, sent: 0, out: 0, days: Array(z.n).fill(0) }
    txt('#quantity', fmt(t.total))
    txt('#duration', `近 ${z.n} 天 Tokens`)
    txt('#in', fmt(t.sent))
    txt('#out', fmt(t.out))
    txt('#share', `${((100 * t.total) / z.total).toFixed(1)}%`)
    bars($('.trend'), t.days)
    all('.quota').forEach((n, k) => {
      n.hidden = !!k && (custom(j) || j >= 4)
      txt(n.children[0], k ? (j === 2 ? 'Claude' : '本周') : info.buckets[j])
      txt(n.children[1], (k ? info.altReset : info.resets)[j])
      txt(n.children[2], (k ? info.altQuota : info.quota)[j])
      n.children[2].className = `pill ${custom(j) || j >= 4 ? '' : (k ? j === 2 : j === 1) ? 'orange' : 'green'}`
    })
    for (let [sel, val] of [
      ['[data-cmd=rename]', a],
      ['[data-cmd=model]', `${model(j, m)} · ${info.levels[l]}`],
      ['aside [data-go="28"]', custom(j) ? info.protocols[protocolOf(j)] : '重新授权']
    ]) {
      let n = $(sel)
      $('.trail', n).firstChild.nodeValue = val
      if (sel.includes('aside')) {
        let l = custom(j) ? '编辑供应商' : '登录授权'
        txt($('b', n), l)
        n.setAttribute('aria-label', custom(j) ? l : val)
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
      input.maxLength = 18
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
    if (a === 'hide-receipt') $('.source-receipt').hidden = true
    if (a === 'try-account') {
      state.tryAccount = Number(b.dataset.index)
      $('.go-home').click()
      return
    }
    if (t === 27) delete state.reauth
    if (b.classList.contains('provider')) {
      state.provider = +b.dataset.index
      state.reauth = false
    }
    if (a === 'browser') {
      notify('等待浏览器授权 · 模拟连接')
    }
    if (a === 'example') demo()
    if (a === 'manual') addModel()
    if (a === 'test') detect()
    if (a === 'toggle') {
      draw()
    }
    if (b.matches('aside [data-go="28"]') && i !== 27) {
      state.reauth = true
      state.provider = brandOf(j)
      if (custom(j)) {
        jump(e, 'relay')
      }
    }
    if ((a === 'save-source' || (i === 28 && t === 26)) && !saveAccount()) {
      e.preventDefault()
      return
    }
    if ([28, 29].includes(i) && t === 26 && state.reauth && !b.dataset.setting) {
      state.reauth = false
      jump(e, 'manage')
    }
  })
})(ui)

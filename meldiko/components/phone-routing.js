window.phoneRouting = ({ $, element, panel, sheet, save, notify, page, state }) => {
  const laptop = page === 'offline'
  const host = laptop ? 'MacBook Pro' : 'Mac mini'
  const basic = ['默认', '低', '中', '高']
  const deep = [...basic, '极高']
  const accounts = [
    {
      name: '个人',
      asset: 'gpt',
      agent: 'Codex',
      plan: 'ChatGPT Plus',
      quota: laptop ? '68%' : '56%',
      reset: '每周 · 周一重置',
      models: { 'GPT-6.3 Astra': deep, 'GPT-6.2 Sol': basic, 'GPT-6.1 Terra': basic }
    },
    {
      name: '托管',
      asset: 'gpt',
      agent: 'Codex',
      plan: 'ChatGPT Business',
      quota: '86%',
      reset: '每周 · 周一重置',
      models: { 'GPT-6.3 Astra': deep, 'GPT-6.2 Astra': deep, 'GPT-6.2 Sol': basic }
    },
    {
      name: '工作',
      asset: 'claude',
      agent: 'Claude Code',
      plan: 'Claude Pro',
      quota: '34%',
      reset: '5 小时 · 48 分钟后重置',
      models: { 'Claude Sonnet': basic, 'Claude Opus': ['默认', '中', '高', '最大'] }
    },
    {
      name: '设计',
      asset: 'gem',
      agent: 'Antigravity',
      plan: 'Google AI Pro',
      quota: '72%',
      reset: '5 小时 · 3 小时后重置',
      models: { 'Gemini Pro': ['默认', '低', '高'], 'Gemini Flash': ['默认', '低'] }
    }
  ]
  const available = laptop ? [0, 2] : [0, 1, 2, 3]
  const icon = (a) => $('[data-asset="' + a.asset + '"]').cloneNode()
  const label = (r) => [accounts[r.account].name, r.model, r.level].join(' · ')
  function control(text, cl, click, selected) {
    const btn = element('button', text, cl)
    btn.type = 'button'
    btn.onclick = click
    if (selected !== undefined) btn.setAttribute('aria-pressed', String(selected))
    return btn
  }
  function details(i) {
    const a = accounts[i]
    panel(a.plan, [
      element('p', a.name + ' · ' + host + ' · ' + a.agent),
      element('span', '剩余 ' + a.quota, 'balance'),
      element('p', a.reset),
      element('p', '在执行电脑上管理授权与密钥。')
    ])
  }
  function integrate() {
    const group = $('[data-do="service-gpt"]').parentElement
    const sample = group.firstElementChild
    group.replaceChildren(
      ...available.map((i) => {
        const a = accounts[i]
        const row = sample.cloneNode(true)
        row.dataset.do = 'account-' + i
        row.querySelector('img').replaceWith(icon(a))
        row.querySelector('strong').textContent = a.name
        row.querySelector('small').textContent = a.plan
        row.querySelector('.status').className = 'balance'
        row.querySelector('.balance').textContent = '剩余 ' + a.quota
        return row
      })
    )
  }
  function setup(record) {
    const index = page === 'chat' ? ({ 2: 2, 3: 3, 4: 3, 6: 2, 7: 2 }[state.thread] ?? 0) : 0
    record.route ??= { account: index, model: Object.keys(accounts[index].models)[0], level: '高' }
    const r = record.route
    const a = accounts[r.account]
    if (record.branch) $('.bar strong').textContent = label(r)
    const offline = laptop && !record.resumed
    const button = $('.model')
    button.setAttribute('aria-label', '选择账户、模型与推理等级')
    const name = element('strong', r.model)
    button.querySelector('span').replaceChildren(a.name + ' ', name, ' ' + r.level)
    const meta = element('div', '', 'route-meta')
    const quota = control(offline ? '等待重连' : '剩余 ' + a.quota, '', () => details(r.account))
    quota.disabled = offline
    quota.replaceChildren(element('span', quota.textContent, 'balance'))
    const engine = element('span', a.agent, 'engine')
    engine.prepend(icon(a))
    meta.append(quota, engine)
    $('.route-meta')?.remove()
    $('.dock').append(meta)
    $('.start-title img')?.replaceWith(icon(a))
    save()
  }
  function open(record, switchAccount) {
    if (laptop && !record.resumed) return notify('请先重连 MacBook Pro，草稿已保留')
    const current = record.route
    const next = { ...current }
    const remembered = {}
    const body = element('div', '', 'picker')
    function draw() {
      const a = accounts[next.account]
      const tabs = element('div', '', 'account-tabs')
      for (const i of available) {
        const tab = control(
          accounts[i].name,
          '',
          () => {
            remembered[next.account] = { ...next }
            Object.assign(
              next,
              remembered[i] ??
                record.branches?.[i]?.route ?? {
                  account: i,
                  model: Object.keys(accounts[i].models)[0],
                  level: '高'
                }
            )
            draw()
          },
          next.account === i
        )
        tabs.append(tab)
      }
      const plan = element('div', '', 'plan-line')
      plan.append(icon(a), element('strong', a.plan), element('span', '剩余 ' + a.quota, 'balance'))
      const list = element('div', '', 'model-list')
      for (const [model, levels] of Object.entries(a.models)) {
        const chosen = model === next.model
        const row = control(
          model,
          '',
          () => {
            next.model = model
            if (!levels.includes(next.level)) next.level = '默认'
            draw()
          },
          chosen
        )
        if (chosen) row.append(element('span', '✓', 'mint'))
        list.append(row)
      }
      const levels = element('div', '', 'level-tabs')
      for (const level of a.models[next.model]) {
        levels.append(
          control(
            level,
            '',
            () => {
              next.level = level
              draw()
            },
            level === next.level
          )
        )
      }
      const footer = element('div', '', 'route-apply')
      const engine = element('span', a.agent, 'engine')
      engine.prepend(icon(a))
      const change =
        next.account !== current.account &&
        (page !== 'compose' || record.branch || record.messages?.length)
      const exists = record.branches?.[next.account]
      const apply = control(
        change ? (exists ? '切回会话' : '新会话继续') : '应用',
        'primary',
        () => {
          if (change) {
            sheet.close()
            switchAccount({ ...next })
            return
          }
          record.route = { ...next }
          setup(record)
          sheet.close()
          notify('下一条消息使用 ' + label(next))
        }
      )
      footer.append(engine, apply)
      body.replaceChildren(
        tabs,
        plan,
        element('small', a.reset + ' · ' + host),
        list,
        element('small', '推理等级'),
        levels,
        ...(change
          ? [
              element(
                'small',
                exists
                  ? '返回该账户的会话，保留各自的记录。'
                  : '保留原会话，仅带入草稿，不转发历史消息。',
                'fork-note'
              )
            ]
          : []),
        footer
      )
    }
    draw()
    panel('账户与模型', [body])
    sheet.scrollTop = 0
  }
  return { open, setup, integrate, details, label }
}

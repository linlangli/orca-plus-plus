;(({
  main,
  $,
  all,
  state,
  page,
  info,
  getFlag,
  prefs,
  hooks,
  events,
  fmt,
  shortDate,
  paintFlags
}) => {
  const landing = main.classList.contains('landing'),
    current = main.dataset.current
  const badge = $('.desk-indicator')
  function indicator() {
    const text = {
      accounts: '4 个已连接',
      mcp: $('#connected')?.textContent + ' 个已连接',
      skills: $('#enabled')?.textContent + ' 个已启用',
      devices: '3 台在线'
    }[current]
    if (!text || !badge) return
    badge.hidden = false
    badge.textContent = text
  }
  function graph() {
    const target = $('.activity-plot')
    const z = info.stat({ ...prefs(), period: state.accountPeriod ?? 1 }),
      w = 940,
      h = 149
    const path = (values) =>
      values
        .map((val, j) => `${(j * w) / (values.length - 1)},${h - (val * h) / z.limit}`)
        .join(' L ')
    const years = z.units.map((u) => shortDate(u.a))
    target.innerHTML = `<div class="desk-y">${Array.from({ length: z.divs + 1 }, (_, i) => `<span>${i === z.divs ? '0' : ((z.divs - i) * z.tick) / 1000 + 'k'}</span>`).join('')}</div>
<div class="desk-plot"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
<defs>${['blue', 'purple'].map((c) => `<linearGradient id="area-${c}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--${c})" stop-opacity=".24"/><stop offset="1" stop-color="var(--${c})" stop-opacity=".02"/></linearGradient>`).join('')}</defs>
${Array.from({ length: z.divs + 1 }, (_, i) => `<path d="M0 ${(i * h) / z.divs}H${w}" stroke="var(--rule)" stroke-dasharray="3 4"/>`).join('')}
${[z.units.map((u) => u.val - u.sent), z.units.map((u) => u.sent)]
  .map((v, i) => {
    const c = i ? 'blue' : 'purple'
    return `<path d="M${path(v)}L${w},${h} H0Z" fill="url(#area-${c})"/><path d="M${path(v)}" fill="none" stroke="var(--${c})" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
  })
  .join('')}</svg>
<div class="desk-hit">${years.map((d, i) => `<div style="--idx:${(i * 100) / (z.n - 1)}%;--w:${100 / (z.n - 1)}%"><span>${d}　${fmt(z.values[i])} Tokens</span></div>`).join('')}</div></div>
<div class="desk-x">${Array.from({ length: 7 }, (_, i) => `<span>${years[Math.round(((z.n - 1) * i) / 6)]}</span>`).join('')}</div>`
  }
  if (page === 26) {
    const chart = $('.desk-activity')
    const details = document.createElement('details')
    const pane = $('.billing .pane')
    const t = $('.acct-table', pane)
    details.className = 'routing'
    const summary = document.createElement('summary')
    summary.innerHTML =
      '<strong>调用偏好</strong><span class="grow"></span><small data-default></small><span class="chev">›</span>'
    details.append(summary)
    const items = [...pane.children]
    for (const node of items.slice(items.indexOf(t) + 1)) details.append(node)
    pane.append(chart, details)
    const line = document.createElement('div')
    line.className = 'line list-title'
    line.innerHTML = '<h2>已连接的账户</h2><span class="grow"></span>'
    line.append($('[data-cmd=range]'))
    pane.prepend(line)
    $('.acct-metrics .link').textContent = '用量详情'
    hooks.push(graph)
    const watch = new MutationObserver(graph)
    watch.observe($('#total'), { childList: true })
  }
  if (page === 48 || page === 45) {
    const skills = page === 45,
      rows = all(skills ? '.skill' : '.srv')
    const seg = document.createElement('div')
    seg.className = 'tabs filters'
    seg.setAttribute('aria-label', '启用状态')
    const options = ['全部', '已启用', '已停用']
    let selected = 0
    options.forEach((v, j) => {
      const el = document.createElement('button')
      el.setAttribute('type', 'button')
      el.textContent = v
      el.addEventListener('click', () => {
        selected = j
        filter()
      })
      seg.append(el)
    })
    const wrapper = $('.extensions .pane')
    const rowBar = document.createElement('div')
    rowBar.className = 'line filterline'
    rowBar.innerHTML =
      (skills ? '<h2>已安装的技能</h2>' : '<h2>服务器 <small id="available-tools"></small></h2>') +
      '<span class="grow"></span>'
    rowBar.append(seg)
    wrapper.prepend(rowBar)
    const empty = document.createElement('p')
    empty.className = 'desk-empty muted'
    empty.textContent = '没有符合条件的项目'
    wrapper.insertBefore(empty, $('.trace'))
    rows.forEach((row, i) => {
      if (skills) {
        const cmd = document.createElement('code')
        cmd.className = 'hotword'
        cmd.textContent = '/' + catalog.skills[i][1]
        row.insertBefore(cmd, row.children[1])
      } else {
        const button = document.createElement('button')
        button.type = 'button'
        button.setAttribute('aria-label', catalog.servers[i][0] + '开关')
        button.setAttribute('role', 'switch')
        button.className = 'switch'
        button.dataset.cmd = 'toggle'
        button.dataset.key = 'srv-' + i
        button.dataset.initial = 'true'
        button.innerHTML = '<i></i>'
        row.insertBefore(button, row.lastElementChild)
      }
    })
    const input = $('input[type=search]')
    function filter() {
      const key = input?.value.toLowerCase().trim() || ''
      let shown = 0
      rows.forEach((r, i) => {
        const disabled = !skills && i === 3 && !state.connected
        const on = !disabled && getFlag(`${skills ? 'skill' : 'srv'}-${i}`, !skills || i !== 4)
        if (!skills) {
          const toggle = $('.switch', r)
          toggle.disabled = disabled
          toggle.setAttribute('aria-checked', String(on))
        }
        r.hidden = !!(
          (key && !r.dataset.search.toLowerCase().includes(key)) ||
          (selected && on !== (selected === 1))
        )
        if (!r.hidden) shown++
      })
      all('.group').forEach((g) => (g.hidden = !$('.skill:not([hidden])', g)))
      if ($('#none')) $('#none').hidden = true
      empty.hidden = shown !== 0
      ;[...seg.children].forEach((el, i) => el.setAttribute('aria-pressed', String(i === selected)))
      if (!skills) {
        $('#available-tools').textContent = $('#tools').textContent + ' 个工具'
        $('#restore').hidden = !!state.connected || selected === 1
      }
      indicator()
    }
    if (input) {
      input.oninput = filter
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          input.value = ''
          filter()
        }
      })
    }
    hooks.push(filter)
    events.push(({ a }) => {
      if (a === 'toggle' || a === 'reconnect') filter()
    })
  }
  if (page === 36) {
    const list = $('.devices .pane')
    const summary = $('.devices .wire')
    const trail = document.createElement('div')
    trail.className = 'host-path'
    trail.append(summary)
    list.prepend(trail)
    const tasks = all('.devices .task')
    if (tasks.length) {
      const title = tasks[0].previousElementSibling
      list.append(title, ...tasks)
    }
    const names = info.allNames[4]
    hooks.push(() => {
      const k = state.desk?.host || 0
      const buttons = ['切换主机', '切回本机', '切换主机']
      const control = $('.wire').firstElementChild
      const delay = ['12 ms', '本机', '28 ms'][k]
      const peers = all('.wire b')
      if (peers.length) peers.at(-1).textContent = names[k]
      $('.wire .cable').lastChild.nodeValue = delay
      $('.wire .cable').hidden = k === 1
      control.hidden = k === 1
      $('.wire').style.gridTemplateColumns = k === 1 ? '1fr' : ''
      $('.wire').lastElementChild.querySelector('small').textContent =
        k === 1 ? '本机执行' : '执行主机'
      if (k === 1)
        $('.wire')
          .lastElementChild.querySelector('svg')
          .replaceWith(control.querySelector('svg').cloneNode(true))
      all('.device').forEach((row, i) => {
        row.classList.toggle('active', i === k)
        const b = $('.btn', row)
        if (!b) return
        b.onclick =
          i === 0 && k !== 0
            ? (ev) => {
                ev.preventDefault()
                state.destination = 0
                $('.go-home').click()
              }
            : null
        b.classList.toggle('plain', i === k)
        b.textContent = i === k ? '正在使用' : buttons[i]
        b.setAttribute('aria-label', b.textContent + ' · ' + names[i])
      })
    })
  }
  hooks.push(indicator)
  events.push(indicator)
})(ui)

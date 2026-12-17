;(({
  main,
  page,
  $,
  all,
  state,
  info,
  prefs,
  fmt,
  txt,
  hide,
  press,
  save,
  notify,
  choose,
  events,
  hooks,
  spark,
  shortDate
}) => {
  let current,
    data,
    focus = 0
  const dim = [55, 63, 64, 65, 66].indexOf(page)
  const probe = $('.probe'),
    plot = $('canvas'),
    ctx = plot.getContext('2d')
  function paint() {
    const c = (current = Object.assign(info.focus(info.seedState(), page), state.stats, {
      aliases: prefs().aliases,
      by: dim
    }))
    const z = (data = info.stat(c))
    const { period, filter, sort, descending } = c,
      { total, input, n, before, ar, units } = z
    const pages = Math.max(1, Math.ceil(ar.length / 4))
    c.page = Math.min(c.page, pages - 1)
    txt(
      '#filter',
      filter ? (filter[0] === 0 ? c.aliases : info.allNames[filter[0]])[filter[1]] : '全部账户'
    )
    txt('#period', info.periodNames[period])
    txt('#us-total', fmt(total))
    txt('#us-input', fmt(input))
    txt('#us-output', fmt(total - input))
    txt('#us-avg', fmt(Math.round(total / n)))
    let btn = $('[data-cmd=compare]')
    hide(btn, !before || n * 2 > 365)
    if (!btn.hidden) {
      btn.className = `pill ${total >= before ? 'green' : 'orange'}`
      txt(btn, `${(total >= before ? '+' : '') + ((total / before - 1) * 100).toFixed(1)}%`)
    }
    txt('#peak', fmt(Math.max(...z.values)))
    txt('#activedays', `${z.values.filter(Boolean).length} / ${n} 天`)
    press('[data-cmd=view]', state.view || 0)
    for (let b of all('.sort')) {
      let active = +b.dataset.index === sort
      b.classList.toggle('active', active)
      $('svg', b).style.transform = descending ? '' : 'rotate(180deg)'
    }
    all('.record').forEach((r, j) => {
      const row = ar[j + c.page * 4]
      if (!row) {
        r.hidden = true
        return
      }
      r.hidden = false
      r.setAttribute('aria-label', `分析 · ${row.v}`)
      txt($('b', r), row.v)
      if (!dim) {
        all('.choice-brand', r).forEach((e, k) => (e.hidden = k !== row.id))
        let s = $('small', r)
        if (!s) {
          s = document.createElement('small')
          $('.stack', r).append(s)
        }
        txt(s, info.plans[row.id])
      }
      let g = row.days
      if (g.length > 40) {
        g = units.map((u) => info.sum(row.days.slice(u.a - z.first, u.b - z.first + 1)))
      }
      spark($('.spark', r), g)
      all('.num', r).forEach((e, k) => txt(e, fmt([row.sent, row.out, row.total][k])))
      let pct = (100 * row.total) / total
      txt($('.share span', r), `${pct.toFixed(1)}%`)
      $('.share i', r).style.setProperty('--pct', `${pct}%`)
    })
    txt('#pagenum', `${c.page + 1} / ${pages}`)
    txt('#records', `共 ${ar.length} 项`)
    hide($('.pagination .flex'), pages <= 1)
    $('[data-cmd=prev]').disabled = c.page === 0
    $('[data-cmd=next]').disabled = c.page + 1 >= pages
    draw()
    point(c.sample >= 0 ? c.sample : units.length - 1)
  }
  function draw() {
    const { units, limit, tick, divs } = data,
      n = units.length
    const col = (name) => getComputedStyle(main).getPropertyValue(`--${name}`).trim()
    const w = 810,
      h = 208,
      x = (i) => (state.view ? ((i + 0.5) * w) / n : 3 + ((w - 6) * i) / (n - 1))
    const top = units.map((u) => u.val),
      lower = units.map((u) => u.sent)
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const label = (s, v, y) => {
      let el = document.createElement('span')
      txt(el, v)
      Object.assign(el.style, y)
      $(s).append(el)
    }
    $('#ticks').replaceChildren()
    $('#x-axis').replaceChildren()
    for (let j = 0; j <= divs; j++) {
      let y = (h * j) / divs,
        v = tick * (divs - j)
      ctx.fillStyle = col('rule')
      ctx.fillRect(0, y, w, 0.75)
      label(
        '#ticks',
        v >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : v >= 1000 ? `${+(v / 1000).toFixed(1)}K` : v,
        { top: `${y}px` }
      )
    }
    for (let j = 0; j < Math.min(n, 7); j++) {
      let idx = Math.round((j * (n - 1)) / (Math.min(n, 7) - 1))
      label('#x-axis', shortDate(units[idx].a), { left: `${(100 * x(idx)) / w}%` })
    }
    if (state.view) {
      let width = Math.min(35, (w / n) * 0.58)
      units.forEach((v, j) => {
        for (let [a, t] of [
          [v.val, 'purple'],
          [v.sent, 'blue']
        ]) {
          ctx.fillStyle = col(t)
          ctx.fillRect(x(j) - width / 2, h, width, (-h * a) / limit)
        }
      })
    } else {
      function line(v) {
        let y = (j) => h - 1 - ((h - 4) * v[j]) / limit
        ctx.beginPath()
        ctx.moveTo(x(0), y(0))
        for (let j = 1; j < n; j++) {
          let t = x(j) - x(j - 1)
          ctx.bezierCurveTo(x(j - 1) + 0.4 * t, y(j - 1), x(j) - 0.4 * t, y(j), x(j), y(j))
        }
      }
      for (let [vals, t] of [
        [top, 'purple'],
        [lower, 'blue']
      ]) {
        line(vals)
        if (t === 'blue') {
          ctx.lineTo(x(n - 1), h)
          ctx.lineTo(x(0), h)
          ctx.closePath()
          ctx.fillStyle = col('bg')
          ctx.fill()
          line(vals)
        }
        ctx.strokeStyle = col(t)
        ctx.lineWidth = 1.8
        ctx.stroke()
        ctx.lineTo(x(n - 1), h)
        ctx.lineTo(x(0), h)
        ctx.closePath()
        let grad = ctx.createLinearGradient(0, 0, 0, h)
        grad.addColorStop(0, `${col(t)}4a`)
        grad.addColorStop(1, `${col(t)}06`)
        ctx.fillStyle = grad
        ctx.fill()
      }
    }
  }
  function point(idx) {
    let { units, limit } = data,
      n = units.length
    focus = Math.min(Math.max(idx, 0), n - 1)
    const u = units[focus]
    txt('#hoverdate', info.dayLabel(u.a) + (u.a === u.b ? '' : ` – ${info.dayLabel(u.b)}`))
    txt('#hover-total', fmt(u.val))
    txt('#hover-input', fmt(u.sent))
    txt('#hover-output', fmt(u.val - u.sent))
    $('.ratio i').style.width = `${u.val ? (100 * u.sent) / u.val : 0}%`
    $('.ratio').style.opacity = u.val ? 1 : 0.16
    $('.crosshair').style.left =
      `${100 * (state.view ? (focus + 0.5) / n : (3 + (804 * focus) / (n - 1)) / 810)}%`
    $('.crosshair i').style.bottom = `${(100 * u.val) / limit}%`
    probe.setAttribute('aria-valuenow', focus + 1)
    probe.setAttribute('aria-valuemin', 1)
    probe.setAttribute('aria-valuemax', n)
  }
  probe.onpointermove = probe.onpointerdown = (e) => {
    let r = probe.getBoundingClientRect(),
      f = (e.clientX - r.left) / r.width
    point(state.view ? Math.floor(f * data.units.length) : Math.round(f * (data.units.length - 1)))
  }
  probe.onkeydown = (e) => {
    if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
      e.preventDefault()
      point(focus + (e.key === 'ArrowRight' ? 1 : -1))
    }
  }
  const update = (patch = {}, repaint = true) => {
    let { filter, period, page, sort, descending } = current
    state.stats = { filter, period, page, sort, descending, ...patch }
    if (repaint) {
      paint()
    }
    save()
  }
  function drill(b, r) {
    if ($('.period-info')) {
      return
    }
    let el = document.createElement('div')
    el.className = 'menu-scrim floating'
    let box = document.createElement('div')
    box.className = 'period-info menu'
    el.append(box)
    main.append(el)
    el.onclick = (e) => {
      if (e.target === el) {
        el.remove()
      }
    }
    const heading = document.createElement('h2')
    txt(heading, r.v)
    box.append(heading)
    for (let [t, v] of [
      ['Token 总量', r.total],
      ['输入', r.sent],
      ['输出', r.out],
      ['日均用量', Math.round(r.total / data.n)]
    ]) {
      let x = document.createElement('div')
      x.className = 'item'
      let l = document.createElement('small'),
        n = document.createElement('b')
      txt(l, t)
      txt(n, fmt(v))
      x.append(l, n)
      box.append(x)
    }
    let close = document.createElement('button')
    close.className = 'btn'
    txt(close, '关闭')
    close.onclick = () => el.remove()
    box.append(close)
  }
  hooks.push(paint)
  new MutationObserver(draw).observe(main, { attributes: true, attributeFilter: ['data-theme'] })
  events.push(({ b, a, j, e }) => {
    let c = current
    if (a === 'period') {
      choose(b, info.periodNames, c.period, (k) => update({ period: k, page: 0 }))
    }
    if (a === 'selectAcct') {
      choose(b, ['全部账户', ...c.aliases], c.filter?.[0] === 0 ? 1 + c.filter[1] : 0, (k) => {
        let tab = k ? dim || 1 : 0
        update({ filter: k ? [0, k - 1] : null, page: 0 }, true)
        if (tab !== dim) $('[data-by="' + tab + '"]').click()
      })
    }
    if (b.hasAttribute('data-by')) {
      update({ sort: 0, descending: true, page: 0 }, dim === +b.dataset.by)
    }
    if (a === 'view') {
      state.view = j
      paint()
    }
    if (a === 'compare') {
      notify('前 ' + data.n + ' 天使用了 ' + fmt(data.before) + ' Tokens')
    }
    if (a === 'prev' || a === 'next') {
      update({ page: c.page + (a === 'prev' ? -1 : 1) })
    }
    if (a === 'sort') {
      update({ page: 0, sort: j, descending: j !== c.sort || !c.descending })
    }
    if (b.matches('.record')) {
      let record = data.ar[c.page * 4 + j]
      if (c.filter) {
        e.preventDefault()
        drill(b, record)
      } else {
        update({ filter: [dim, record.id], sort: 0, descending: true, page: 0 }, false)
      }
    }
  })
})(ui)

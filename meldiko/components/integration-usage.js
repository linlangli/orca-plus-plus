;(({ $, all, main, state, info, hooks, events, choose, getFlag, fmt, shortDate }) => {
  const kind = main.dataset.current
  const skills = kind === 'skills'
  const table = $('.integration-table')
  const rows = all('.row', table)
  const series = all('.usage-series')
  const orders = all('[data-cmd="sort-usage"]')
  const filters = all('[data-cmd="integration-filter"]')
  const input = $('input[type="search"]')
  const dates = info.stat({ ...info.seedState(), period: 2 })
  const periods = info.periodNames.slice(0, 3)
  const settings = () =>
    ((state.usageLists ??= {})[kind] ??= { order: 0, descending: true, filter: 0 })
  // 示例日用量按工作台的活跃日期分配，停用后仍保留历史记录。
  const samples = skills
    ? [
        { share: 0.123, unit: 1780, ms: 3540, idle: 0 },
        { share: 0.071, unit: 1320, ms: 2130, idle: 0 },
        { share: 0.06, unit: 1980, ms: 2860, idle: 0 },
        { share: 0.027, unit: 680, ms: 1020, idle: 0 },
        { share: 0.015, unit: 1240, ms: 1760, idle: 9 }
      ]
    : [
        { share: 0.154, unit: 478, ms: 840, idle: 0 },
        { share: 0.115, unit: 747, ms: 1420, idle: 0 },
        { share: 0.058, unit: 609, ms: 560, idle: 0 },
        { share: 0.031, unit: 513, ms: 1160, idle: 4 }
      ]
  const historyByItem = samples.map(({ share, unit, ms, idle }, i) =>
    dates.values.map((total, d) => {
      const w = (i + 1) * 3.7 + d * 1.63
      if (!total || d >= dates.n - idle) return { calls: 0, tokens: 0, elapsed: 0, received: 0 }
      const tokens = Math.round(total * share * (1 + 0.35 * Math.sin(w) + 0.14 * Math.cos(w * 1.6)))
      const calls = Math.max(1, Math.round(tokens / (unit * (1 + 0.25 * Math.cos(w * 2)))))
      return {
        calls,
        tokens,
        elapsed: Math.round(
          calls * ms * (1 + 0.41 * Math.sin(w * 0.51) + 0.19 * Math.cos(w * 0.3))
        ),
        received: Math.round(tokens * (0.64 + 0.13 * Math.sin(w * 0.8)))
      }
    })
  )
  function combine(parts) {
    let calls = 0,
      tokens = 0,
      elapsed = 0,
      received = 0
    for (const day of parts) {
      calls += day.calls
      tokens += day.tokens
      elapsed += day.elapsed
      received += day.received
    }
    return {
      calls,
      tokens,
      elapsed,
      received,
      perCall: calls ? tokens / calls : null,
      duration: calls ? elapsed / calls : null
    }
  }
  const columns = ['calls', 'tokens', 'perCall', 'duration']
  const sec = (ms) => (ms == null ? '—' : (ms / 1000).toFixed(2))
  const average = (n) => (n == null ? '—' : fmt(Math.round(n)))
  function line(values, width, height, limit, area) {
    const dx = (width - 6) / (values.length - 1)
    let path = '',
      previous
    const result = []
    function finish() {
      if (!path) return
      const ending = area ? `<path d="${path}V${height}H${start}Z" fill="url(#${area})"/>` : ''
      const mark =
        previous.x === start || previous.x >= width - 3
          ? `<circle cx="${previous.x}" cy="${previous.y}" r="${area ? 2.5 : 1.25}" fill="currentColor"/>`
          : ''
      result.push(
        `${ending}<path d="${path}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>${mark}`
      )
      path = ''
    }
    let start = 0
    values.forEach((v, i) => {
      if (v == null) {
        finish()
        return
      }
      const x = +(3 + i * dx).toFixed(2),
        y = +(height - 4 - ((height - 9) * v) / limit).toFixed(2)
      if (!path) {
        path = `M${x} ${y}`
        start = x
      } else if (area) {
        const mid = ((x + previous.x) / 2).toFixed(2)
        path += `C${mid} ${previous.y} ${mid} ${y} ${x} ${y}`
      } else path += `L${x} ${y}`
      previous = { x, y }
    })
    finish()
    return result.join('')
  }
  function draw(chart, index, daily) {
    const w = 340,
      h = 64
    const values = daily.map((s) => [s.calls, s.tokens, s.duration][index])
    const ceiling = Math.max(1, ...values.map((v) => v ?? 0))
    const fill = 'usage-fade-' + index
    const step = w / daily.length
    const plot = $('.series-plot', chart)
    const svg = $('svg', plot)
    function tokenBar(s, i) {
      const full = ((h - 5) * s.tokens) / ceiling,
        top = h - full
      const width = Math.min(step * 0.68, 14)
      const x = (i + 0.5) * step - width / 2
      return `<rect x="${x}" width="${width}" y="${top}" height="${full}" rx="1.5" fill="currentColor" opacity=".4"/><rect x="${x}" width="${width}" y="${h - ((h - 5) * s.received) / ceiling}" height="${((h - 5) * s.received) / ceiling}" rx="1" fill="currentColor"/>`
    }
    svg.innerHTML =
      index === 1
        ? daily.map(tokenBar).join('')
        : `<defs><linearGradient id="${fill}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity=".008"/></linearGradient></defs>` +
          line(values, w, h, ceiling, fill)
    const date = (d) => shortDate(365 - daily.length + d)
    $('.series-range', chart).innerHTML = [0, Math.floor((daily.length - 1) / 2), daily.length - 1]
      .map((d) => `<span>${date(d)}</span>`)
      .join('')
    plot.setAttribute('aria-valuemin', '1')
    plot.setAttribute('aria-valuemax', daily.length)
    const format = (d) =>
      index === 0
        ? `${fmt(d.calls)} 次`
        : index === 1
          ? `输入 ${fmt(d.received)} · 输出 ${fmt(d.tokens - d.received)}`
          : d.calls
            ? sec(d.duration) + ' s'
            : '无调用'
    const tip = $('.probe-day', plot)
    const setDay = (pos, show = true) => {
      const day = Math.max(0, Math.min(pos, daily.length - 1))
      const x =
        index === 1 ? (day + 0.5) / daily.length : (3 + (day * (w - 6)) / (daily.length - 1)) / w
      plot.setAttribute('aria-valuenow', day + 1)
      tip.textContent = `${date(day)}　${format(daily[day])}`
      plot.setAttribute('aria-valuetext', tip.textContent)
      plot.style.setProperty('--probe-x', `${x * 100}%`)
      tip.hidden = !show
    }
    setDay(daily.length - 1, false)
    plot.onpointermove = plot.onpointerdown = (e) => {
      const r = plot.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width
      setDay(
        index === 1
          ? Math.floor(x * daily.length)
          : Math.round(((x * w - 3) * (daily.length - 1)) / (w - 6))
      )
    }
    plot.onpointerleave = plot.onblur = () => {
      tip.hidden = true
    }
    plot.onfocus = () => setDay(+plot.getAttribute('aria-valuenow') - 1)
    plot.onkeydown = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      setDay(+plot.getAttribute('aria-valuenow') - (e.key === 'ArrowLeft' ? 2 : 0))
    }
  }
  function overview(items, n) {
    const summary = combine(items)
    const daily = Array.from({ length: n }, (_, i) => combine(items.map((v) => v.days[i])))
    const labels = [fmt(summary.calls), fmt(summary.tokens), sec(summary.duration)]
    const hints = [
      `日均 ${fmt(Math.round(summary.calls / n))} 次`,
      `<i></i>输入 <i></i>输出`,
      summary.calls ? '按调用次数加权' : '暂无调用'
    ]
    series.forEach((chart, i) => {
      $('.series-number strong', chart).textContent = labels[i]
      $('.series-number span', chart).textContent =
        i === 0 ? '次' : i === 2 && summary.calls ? 's' : ''
      $('.series-hint', chart).innerHTML = hints[i]
      draw(chart, i, daily)
    })
  }
  function paint() {
    const { order, descending, filter } = settings()
    const period = state.integrationPeriod ?? 1
    const n = info.durations[period]
    $('.integration-period').textContent = periods[period]
    const query = input?.value.toLowerCase().trim().replace(/^\//, '')
    const items = []
    for (const row of rows) {
      const index = Number(row.dataset.index)
      const expired = !skills && index === 3 && !state.connected
      const toggle = $('.switch', row)
      const on = !expired && getFlag(toggle.dataset.key, toggle.dataset.initial === 'true')
      toggle.disabled = expired
      toggle.setAttribute('aria-checked', String(on))
      row.hidden = !!(
        (query && !row.dataset.search.toLowerCase().includes(query)) ||
        (filter && on !== (filter === 1))
      )
      if (row.hidden) continue
      const days = historyByItem[index].slice(-n)
      const item = combine(days)
      items.push({ ...item, days, row })
      $('.usage-calls span', row).textContent = fmt(item.calls)
      const points = days.map((d) => d.calls)
      $('.mini-trend', row).innerHTML = item.calls
        ? line(points, 63, 22, Math.max(...points), '')
        : ''
      const amount = $('.usage-tokens', row)
      amount.textContent = fmt(item.tokens)
      amount.tabIndex = 0
      amount.dataset.breakdown = `输入 ${fmt(item.received)} · 输出 ${fmt(item.tokens - item.received)}`
      amount.setAttribute(
        'aria-label',
        `Token 消耗 ${fmt(item.tokens)}，${amount.dataset.breakdown}`
      )
      $('.usage-per-call', row).textContent = average(item.perCall)
      $('.usage-time', row).innerHTML = sec(item.duration) + (item.calls ? '<small>s</small>' : '')
    }
    const key = columns[order]
    items.sort((a, b) => {
      if (a[key] === null || b[key] === null)
        return Number(a[key] === null) - Number(b[key] === null)
      return (descending ? -1 : 1) * (a[key] - b[key])
    })
    items.forEach((item) => table.append(item.row))
    orders.forEach((button, i) => {
      button.dataset.direction = i !== order ? '' : descending ? 'down' : 'up'
      button.setAttribute('aria-pressed', String(i === order))
      button.title = i === order && descending ? '升序排列' : '降序排列'
    })
    filters.forEach((el, i) => el.setAttribute('aria-pressed', String(i === filter)))
    $('#none').hidden = items.length > 0
    $('.list-name').textContent = skills ? '已安装的技能' : '服务器'
    const availableTools = filter === 2 ? 0 : $('#tools')?.textContent
    $('.item-count').textContent = skills
      ? `${items.length} 项`
      : `${items.length} 台 · ${availableTools} 个工具可用`
    overview(items, n)
  }
  hooks.push(paint)
  events.push(({ a, b, j }) => {
    const config = settings()
    if (a === 'integration-period') {
      choose(
        b,
        periods,
        state.integrationPeriod ?? 1,
        (v) => {
          state.integrationPeriod = v
          paint()
        },
        145
      )
      return
    }
    if (a === 'sort-usage') {
      config.descending = config.order !== j || !config.descending
      config.order = j
    } else if (a === 'integration-filter') config.filter = j
    else if (!['toggle', 'reconnect'].includes(a)) return
    paint()
  })
  if (input) {
    input.oninput = paint
    input.onkeydown = (e) => {
      if (e.key === 'Enter') $('.skill:not([hidden]) .primary-cell')?.click()
      if (e.key === 'Escape') {
        e.stopPropagation()
        input.value = ''
        paint()
      }
    }
  }
})(ui)

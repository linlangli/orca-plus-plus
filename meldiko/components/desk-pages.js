;(({ main, $, state, page, info, prefs, hooks, events, fmt, shortDate }) => {
  const current = main.dataset.current
  const badge = $('.desk-indicator')
  function indicator() {
    const text = {
      accounts: prefs().aliases.length + ' 个已连接',
      mcp: $('#connected')?.textContent + ' 个已连接',
      skills: $('#enabled')?.textContent + ' 个已启用'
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
    line.innerHTML =
      '<div class="source-tabs" role="group" aria-label="账户类型"></div><span class="grow"></span>'
    const buttons = ['全部账户', '官方账号', 'API 供应商'].map((name, i) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = name
      button.onclick = () => filter(i)
      $('.source-tabs', line).append(button)
      return button
    })
    let type = 0
    function filter(index) {
      type = index
      const rows = Array.from(t.querySelectorAll('.account'))
      const count = rows.filter((row) => row.dataset.kind === 'api').length
      buttons.forEach((b, k) => {
        b.setAttribute('aria-pressed', k === index)
        b.dataset.count = [rows.length, rows.length - count, count][k]
      })
      rows.forEach(
        (row) => (row.hidden = !!index && (row.dataset.kind === 'api' ? 2 : 1) !== index)
      )
    }
    hooks.push(() => filter(type))
    line.append($('[data-cmd=range]'))
    const receipt = document.createElement('div')
    receipt.className = 'source-receipt'
    receipt.setAttribute('role', 'status')
    receipt.hidden = true
    receipt.innerHTML =
      '<svg width="16" height="16" class="ico" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><use href="#icCircleCheck"></use></svg><span></span><button type="button" data-cmd="try-account">在会话中选用 <svg width="13" height="13" class="ico" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><use href="#icArrowUpRight"></use></svg></button><button type="button" data-cmd="hide-receipt" aria-label="关闭提示"><svg width="15" height="15" class="ico" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><use href="#icX"></use></svg></button>'
    pane.prepend(receipt, line)
    $('.acct-metrics .link').textContent = '用量详情'
    hooks.push(graph)
    const watch = new MutationObserver(graph)
    watch.observe($('#total'), { childList: true })
  }
  hooks.push(indicator)
  events.push(indicator)
})(ui)

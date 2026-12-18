function contextUsage(api, usage, detail = false) {
  const { ic, esc, fill } = api
  const { max, left, percent, compact, model, project } = usage
  const used = max - left
  const low = percent <= 12
  const summary = compact
    ? '较早的对话已自动整理，原文仍可回看。'
    : low
      ? '下次发送时自动整理，保留聊天原文。'
      : '接近上限时自动整理，保留聊天原文。'
  const parts = project
    ? [
        ['对话消息', 'blue', 0.39],
        ['文件引用', 'purple', 0.3],
        ['工具输出', 'green', 0.22],
        ['系统指令', 'orange', 0.09]
      ]
    : [
        ['对话消息', 'blue', 0.82],
        ['系统指令', 'orange', 0.18]
      ]
  let offset = 0
  const slices = parts.map(([title, tone, weight], i) => {
    const size = i === parts.length - 1 ? used - offset : Math.round(used * weight * 10) / 10
    const row = { title, tone, size, from: offset, pct: (size / max) * 100 }
    offset += size
    return row
  })
  if (!detail) {
    const ring = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" pathLength="100"/><circle cx="8" cy="8" r="6" pathLength="100" stroke-dasharray="${percent} 100" transform="rotate(-90 8 8)"/></svg>`
    return `<div class="context-meter ${usage.showTip ? 'demo' : ''} ${low ? 'is-low' : ''}">
      <button type="button" data-ba="capacity" aria-label="上下文可用 ${percent}%，查看用量详情" aria-haspopup="dialog" aria-describedby="capacity-tip">${ring}<b>${percent}%</b></button>
      <div id="capacity-tip" class="context-hint" role="tooltip">
        <div class="fl"><b>上下文用量</b>${fill}<span>${used}K / ${max}K tokens</span></div>
        <div class="cu-scale" aria-hidden="true">${slices.map((s) => `<i class="${s.tone}" style="width:${s.pct}%"></i>`).join('')}</div>
        <div class="fl"><small>已用 ${100 - percent}%</small>${fill}<small>可用 ${left}K · ${percent}%</small></div>
        ${low || compact ? `<small class="cu-tip">${summary}</small>` : ''}
      </div>
    </div>`
  }
  let extra = 100 - percent
  for (const slice of slices) {
    slice.label = Math.floor(slice.pct)
    extra -= slice.label
  }
  const byRemainder = [...slices].sort((a, b) => b.pct - b.label - (a.pct - a.label))
  for (const slice of byRemainder.slice(0, extra)) slice.label++
  const format = (n) => Number(n.toFixed(1)) + 'K'
  const arcs = slices
    .map(
      ({ tone, from, pct }) =>
        `<circle class="${tone}" cx="79" cy="79" r="67" pathLength="100" stroke-dasharray="${Math.max(0.1, pct - 0.48)} 100" stroke-dashoffset="${(-from / max) * 100}"/>`
    )
    .join('')
  const item = ({ title, tone, size, label }) =>
    `<div class="cu-entry"><i class="${tone}"></i><span>${title}</span><b>${format(size)}</b><small>${label === 0 && size > 0 ? '&lt;1' : label}%</small></div>`
  const items = [...slices, { title: '可用空间', tone: 'cu-free', size: left, label: percent }]
  return `<div class="ba-shade cu-backdrop"><section class="ba-sheet cu-dialog" role="dialog" aria-modal="true" aria-labelledby="cu-title">
    <header class="fl">${ic('Layers', 17, 'sub')}<b id="cu-title">上下文用量</b>${fill}<small class="el">${esc(model)}</small><button type="button" class="ib" data-ba="cancel" aria-label="关闭用量详情">${ic('X', 16)}</button></header>
    <div class="cu-body">
      <div class="cu-split">
        <div class="cu-dial">
          <svg viewBox="0 0 158 158" aria-hidden="true"><circle class="cu-free" cx="79" cy="79" r="67"/>${arcs}</svg>
          <div><small>已使用</small><strong>${used}K</strong><small>共 ${max}K tokens</small></div>
        </div>
        <div class="cu-legend">${items.map(item).join('')}</div>
      </div>
      <div class="fl cu-caption"><b>用量变化</b><small>近 30 分钟</small>${fill}${compact ? `<span class="green">${ic('Check', 13)}已自动整理</span>` : `<span class="${low ? 'orange' : 'mut'}">${percent}% 可用</span>`}</div>
      ${usagePlot(used, max, compact, low)}
      <div class="fl cu-note">${ic('Sparkles', 14)}${summary}</div>
    </div>
  </section></div>`
}

function usagePlot(used, max, compact, low) {
  const shape = [
    0.12, 0.13, 0.16, 0.16, 0.19, 0.27, 0.28, 0.28, 0.34, 0.37, 0.38, 0.46, 0.49, 0.49, 0.52, 0.54,
    0.57, 0.63, 0.68, 0.68, 0.71, 0.76, 0.81, 0.83, 0.84, 0.86, 0.88, 0.89, 0.93, 0.99, 1
  ]
  const samples = shape.map((k, i) => {
    if (!compact) return Math.max(1, k * used)
    if (i < 24) return (k / shape[23]) * (max - 10)
    return used * (0.82 + 0.03 * (i - 24))
  })
  const high = Math.min(max, Math.ceil(Math.max(...samples) / 10) * 10)
  const points = samples.map((size, i) => ({
    x: i * 13 + 4,
    y: 90 - (80 * size) / high,
    size: Math.round(size * 10) / 10
  }))
  const line = points.map(({ x, y }) => x + ',' + y).join(' ')
  const last = points.at(-1)
  const time = (i) => '10:' + String(i + 15)
  const guide = compact
    ? `<line class="cu-guide green" x1="316" y1="8" x2="316" y2="91"/><circle class="cu-mark green" cx="316" cy="${points[24].y}" r="3.5"/>`
    : ''
  return `<svg class="cu-plot${low ? ' is-low' : ''}" viewBox="0 0 440 116" role="img" aria-label="近 30 分钟，已用空间从 ${points[0].size}K 变为 ${used}K tokens${compact ? '，期间自动整理一次' : ''}">
    <defs><linearGradient id="cu-fill" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".23"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>
    ${[0, 0.5, 1].map((r) => `<line class="cu-grid" x1="4" x2="396" y1="${90 - r * 80}" y2="${90 - r * 80}"/><text x="439" y="${94 - r * 80}" text-anchor="end">${r ? high * r + 'K' : '0'}</text>`).join('')}
    <polygon points="4,90 ${line} 394,90" fill="url(#cu-fill)"/>
    <polyline points="${line}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/>
    ${guide}<circle cx="394" cy="${last.y}" r="6.5" fill="currentColor" opacity=".15"/><circle cx="394" cy="${last.y}" r="3.4" class="cu-mark"/>
    ${[0, 10, 20, 30].map((i) => `<text x="${points[i].x}" y="110" text-anchor="${i === 0 ? 'start' : i === 30 ? 'end' : 'middle'}">${time(i)}</text>`).join('')}
    ${points
      .map(
        (
          { x, y, size },
          i
        ) => `<g class="cu-probe"><rect x="${x - 6.5}" y="0" width="13" height="94" fill="transparent"/><g>
      <line class="cu-guide" x1="${x}" x2="${x}" y1="8" y2="90"/><circle cx="${x}" cy="${y}" class="cu-mark" r="3.5"/>
      <g transform="translate(${Math.min(324, Math.max(0, x - 54))},${y < 42 ? y + 9 : y - 33})"><rect width="108" height="24" rx="6"/><text x="54" y="16" text-anchor="middle">${time(i)} · ${size}K</text></g>
    </g></g>`
      )
      .join('')}
  </svg>`
}

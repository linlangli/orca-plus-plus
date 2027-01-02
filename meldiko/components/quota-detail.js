let quotaOpen = true
let quotaUpdated = '1 月 2 日 14:32'
const quotaWindows = [
  ['5 小时额度', 78, '今天 16:30'],
  ['每周额度', 56, '1 月 4 日 周一 09:00']
]

function composerQuota(ic, logo, account) {
  const rows = quotaWindows
    .map(
      ([label, remaining, reset]) => `
    <section class="qd-window">
      <div><strong>${label}</strong><span>剩余 <b>${remaining}%</b></span></div>
      <div class="qd-meter" role="meter" aria-label="${label}剩余" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${remaining}"><i style="width:${remaining}%"></i></div>
      <div class="qd-caption"><span>已用 ${100 - remaining}%</span><span>${reset} 重置</span></div>
    </section>`
    )
    .join('')
  return `<button id="qd-trigger" aria-haspopup="dialog" aria-expanded="${quotaOpen}" aria-controls="qd-panel">
      剩余 56% · 每周 ${ic('ChevronUp', 12)}
    </button>
    <section id="qd-panel" class="pop" role="dialog" aria-label="账户额度" ${quotaOpen ? '' : 'hidden'}>
      <header>${logo}<strong>${account[0]}</strong><span>${account[1]}</span>
        <button type="button" aria-label="关闭额度详情" title="关闭" id="qd-close">${ic('X', 16)}</button>
      </header>
      ${rows}
      <footer aria-live="polite"><span id="qd-stamp">上次更新　${quotaUpdated}</span>
        <button type="button" title="刷新额度" aria-label="刷新额度" id="qd-sync">${ic('RefreshCcw', 15)}</button>
      </footer>
    </section>`
}

function setQuotaOpen(next, restore) {
  const trigger = document.getElementById('qd-trigger')
  const panel = document.getElementById('qd-panel')
  if (!trigger || !panel) return
  quotaOpen = next
  panel.hidden = !next
  trigger.setAttribute('aria-expanded', String(next))
  if (restore) trigger.focus({ preventScroll: true })
}
document.addEventListener(
  'click',
  (event) => {
    const el = event.target
    if (el.closest('#qd-trigger')) return setQuotaOpen(!quotaOpen)
    if (el.closest('#qd-close')) return setQuotaOpen(false, true)
    if (!el.closest('#qd-panel')) return setQuotaOpen(false)
    const refresh = el.closest('#qd-sync')
    if (!refresh || refresh.disabled) return
    const stamp = document.getElementById('qd-stamp')
    refresh.disabled = true
    stamp.textContent = '正在更新…'
    setTimeout(() => {
      quotaUpdated = '1 月 2 日 14:35'
      stamp.textContent = `上次更新　${quotaUpdated}`
      refresh.disabled = false
    }, 650)
  },
  true
)
document.addEventListener(
  'keydown',
  (event) => {
    if (event.key === 'Escape' && quotaOpen && document.getElementById('qd-panel')) {
      event.stopPropagation()
      setQuotaOpen(false, true)
    }
  },
  true
)

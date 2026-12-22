const ui = (() => {
  const $ = (s, r = document) => r.querySelector(s),
    all = (s, r = document) => Array.from(r.querySelectorAll(s))
  const main = $('main'),
    page = +main.dataset.number,
    bind = $('output[data-bind]'),
    field = $('#journey').elements.review
  const state = { flags: {}, theme: 'dark' },
    hooks = [],
    events = []
  const info = usageData
  const prefs = () => ({ ...info.seedState(), ...state.accounts })
  const model = (j, m) => info.modelSet[j][m]
  const label = () => {
    let {
      base: [j, m, l],
      aliases
    } = prefs()
    return [aliases[j], model(j, m), info.levels[l]].join(' · ')
  }
  const fmt = info.locale
  const txt = (s, x) => {
    let e = typeof s === 'string' ? $(s) : s
    if (e && e.textContent !== String(x)) {
      e.textContent = x
    }
    return e
  }
  const hide = (s, b = true) => {
    let e = typeof s === 'string' ? $(s) : s
    if (e) {
      e.hidden = b
    }
  }
  const press = (els, k) => all(els).forEach((n, j) => n.setAttribute('aria-pressed', j === k))
  const save = () => (field.value = JSON.stringify(state))
  function notify(t) {
    const el = txt('#toast', t)
    el.hidden = false
    clearTimeout(el.timer)
    el.timer = setTimeout(() => (el.hidden = true), 2000)
  }
  function close() {
    all('.floating').forEach((e) => e.remove())
  }
  function position(p, b) {
    let a = b.getBoundingClientRect(),
      r = main.getBoundingClientRect(),
      k = 1500 / r.width
    let x = (a.right - r.left) * k - p.offsetWidth,
      y = (a.bottom - r.top) * k + 6
    if (y + p.offsetHeight > 930) {
      y = (a.top - r.top) * k - p.offsetHeight - 6
    }
    p.style.left = `${Math.max(10, Math.min(x, 1490 - p.offsetWidth))}px`
    p.style.top = `${Math.max(10, y)}px`
  }
  function popup(b, w = 196) {
    close()
    let p = document.createElement('div')
    p.className = 'menu floating'
    p.style.width = `${w}px`
    main.append(p)
    return p
  }
  function option(p, t, fn, c = '') {
    let b = document.createElement('button')
    b.type = 'button'
    b.textContent = t
    b.className = c
    b.onclick = fn
    p.append(b)
    return b
  }
  function choose(b, options, active, fn, w = 184) {
    let p = popup(b, w)
    options.forEach((t, j) =>
      option(
        p,
        t,
        () => {
          close()
          fn(j, t)
          save()
        },
        j === active ? 'chosen' : ''
      )
    )
    position(p, b)
  }
  function jump(ev, key) {
    let b = $(`[data-route="${key}"]`)
    if (!b) {
      return
    }
    ev?.preventDefault()
    save()
    b.click()
    return true
  }
  const getFlag = (key, initial = true) => state.flags[key] ?? initial
  function paintFlags() {
    for (let el of all('.switch')) {
      el.setAttribute('aria-checked', getFlag(el.dataset.key, el.dataset.initial === 'true'))
    }
    main.classList.toggle('reduce', getFlag('减少动态效果', false))
  }
  function paint() {
    info.syncSources(state)
    main.dataset.theme = state.theme
    $(`nav [data-setting="${main.dataset.current}"]`)?.setAttribute('aria-current', 'page')
    txt('.person', state.name || 'Linlang')
    if (state.picture && $('nav .avatar')) {
      $('nav .avatar').src = state.picture
    }
    for (let el of all('[data-default]')) {
      txt(el, label())
    }
    paintFlags()
    for (let fn of hooks) {
      fn()
    }
    save()
  }
  function load(v) {
    if (v) {
      try {
        Object.assign(state, JSON.parse(v))
      } catch {
        return
      }
    }
    paint()
  }
  new MutationObserver(() => load(bind.value)).observe(bind, {
    childList: true,
    subtree: true,
    characterData: true
  })
  field.addEventListener('input', () => load(field.value))
  document.addEventListener('DOMContentLoaded', () => load(bind.value || field.value))
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.floating')) {
      close()
    }
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if ($('.floating')) {
        close()
      } else if (page === 62) {
        $('[data-dismiss]').click()
      }
    }
  })
  main.addEventListener('click', (e) => {
    let b = e.target.closest('button')
    if (!b) {
      const row = e.target.closest('.row,.item')
      if (row && !e.target.closest('input,select,a,textarea')) {
        const action = $('.primary-cell,.edit-card,.acct-name,.switch,button', row)
        if (action) {
          action.click()
        }
      }
      return
    }
    if (b.disabled) {
      return
    }
    let a = b.dataset.cmd,
      j = +(b.dataset.index ?? 0),
      t = +b.dataset.go
    if (a === 'theme') {
      state.theme = state.theme === 'dark' ? 'light' : 'dark'
      main.dataset.theme = state.theme
      save()
      return
    }
    if (a === 'toggle') {
      let key = b.dataset.key
      state.flags[key] = b.getAttribute('aria-checked') !== 'true'
      paintFlags()
    }
    if (b.hasAttribute('data-home') && state.home) {
      let home = $(`[data-option=return][data-value="${state.home}"]`)
      if (home) {
        e.preventDefault()
        save()
        home.click()
        return
      }
    }
    if (b.dataset.setting) {
      if (t === 55) {
        delete state.stats
      }
      if (t === 59) {
        state.section = 0
      }
      delete state.reauth
    }
    if (t === 9) {
      state.pick = prefs().base.slice()
      state.origin = page === 62 ? 26 : page
      if (state.pick[0] && jump(e, `model${state.pick[0]}`)) {
        return
      }
    }
    if (a === 'sync') {
      notify('已刷新账户额度 · 演示')
    }
    for (let fn of events) {
      fn({ b, a, t, j, e, l: b.getAttribute('aria-label') })
    }
    save()
  })
  function spark(svg, d) {
    let max = Math.max(1, ...d)
    $('polyline', svg).setAttribute(
      'points',
      d.map((v, j) => [1 + (60 * j) / (d.length - 1), 21 - (v / max) * 19].join(',')).join(' ')
    )
  }
  function shortDate(i) {
    let d = info.dates[i]
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`
  }
  function bars(box, days) {
    let plot = $('.bars', box),
      n = days.length,
      h = Math.max(1, ...days)
    plot.replaceChildren(
      ...days.map((v) => {
        let el = document.createElement('i')
        el.style.height = `${Math.max(1, (v / h) * 97)}%`
        return el
      })
    )
    let idx = 0
    function focus(i) {
      idx = Math.max(0, Math.min(i, n - 1))
      all('i', plot).forEach((el, j) => el.classList.toggle('hot', idx === j))
      txt($('b', box), `${shortDate(365 - n + idx)}  ·  ${fmt(days[idx])}`)
      plot.setAttribute('aria-valuenow', idx + 1)
      plot.setAttribute('aria-valuetext', $('b', box).textContent)
    }
    plot.setAttribute('aria-valuemax', n)
    plot.onpointermove = plot.onpointerdown = (e) => {
      let r = plot.getBoundingClientRect()
      focus(Math.floor((n * (e.clientX - r.left)) / r.width))
    }
    plot.onkeydown = (e) => {
      if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
        e.preventDefault()
        focus(idx + (e.key === 'ArrowRight' ? 1 : -1))
      }
    }
    all('time', box).forEach((e, j) => txt(e, shortDate(365 - n + Math.round((j * (n - 1)) / 2))))
    focus(n - 1)
  }
  return {
    $,
    all,
    main,
    page,
    state,
    info,
    prefs,
    model,
    label,
    fmt,
    txt,
    hide,
    press,
    save,
    notify,
    close,
    position,
    popup,
    option,
    choose,
    jump,
    getFlag,
    paintFlags,
    paint,
    hooks,
    events,
    spark,
    shortDate,
    bars
  }
})()

;(({ events, $, all, txt }) => {
  if (!$('.trace')) {
    return
  }
  let timer
  events.push(({ a, b }) => {
    if (a === 'inspect') {
      all('.spanrow').forEach((el) => el.classList.toggle('active', el === b))
      txt('#step-info', `${b.dataset.tool} · ${b.dataset.start} – ${b.dataset.end} ms`)
    }
    if (a === 'replay') {
      const grid = $('.timegrid')
      grid.classList.remove('playing')
      void grid.offsetWidth
      grid.classList.add('playing')
      clearTimeout(timer)
      txt('.tracefoot .dot', '回放中')
      timer = setTimeout(() => {
        grid.classList.remove('playing')
        txt('.tracefoot .dot', `已完成 · ${$('.trace').dataset.elapsed} s`)
      }, 2400)
    }
  })
})(ui)

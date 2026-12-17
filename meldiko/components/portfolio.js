;(({
  page: i,
  $,
  all,
  info,
  state,
  txt,
  fmt,
  bars,
  spark,
  press,
  events,
  hooks,
  choose,
  notify,
  hide,
  save
}) => {
  const { stat, seedState, dayLabel } = info
  const images = all('#sources img').map((n) => n.src)
  const example = {
    projects: ['Field Notes', 'Studio Index', 'Archive'].map((v, k) => ({
      title: v,
      source: v,
      sub: ['冰岛旅行摄影集', '生成艺术实验室', '设计灵感收藏夹'][k],
      image: k + 4,
      show: true
    })),
    works: [true, true, true]
  }
  const base = () => state.portfolio || example
  const draft = () => (state.draft ??= structuredClone(base()))
  const data = () => ([53, 54].includes(i) ? draft() : base())
  const source = (k) => (typeof k === 'string' ? k : images[k])
  const idx = () => state.selected ?? 0
  const chosen = () => data().projects[idx()]
  const total = stat(seedState())
  const projects = stat({ ...seedState(), by: 2 }).ar
  function calendar() {
    const span = state.span ?? 4,
      r = stat({ ...seedState(), period: span }),
      d = r.values
    let streak = 0
    for (let x = 364; x >= r.first && tokensByDay[x]; x--) {
      streak++
    }
    txt('#volume', fmt(r.total))
    txt('#streak', `活跃 ${d.filter(Boolean).length} 天   ·   连续 ${streak} 天`)
    txt('[data-cmd=span]', `${info.periodNames[span]} ⌄`)
    const cal = $('#calendar'),
      offset = (info.dates[r.first].getUTCDay() + 6) % 7
    let cols = Math.ceil((offset + r.n) / 7),
      start = -5
    cal.style.setProperty('--n', cols)
    cal.classList.toggle('few', span < 4)
    cal.replaceChildren()
    function cell(x, y, t, c) {
      let s = document.createElement('span')
      s.style.gridArea = `${y} / ${x}`
      s.textContent = t
      s.className = c
      cal.append(s)
      return s
    }
    ;['一', '三', '五', '日'].forEach((w, j) => cell(1, 2 + j * 2, `周${w}`, 'weekday'))
    d.forEach((v, j) => {
      let n = j + r.first,
        dt = info.dates[n],
        x = 2 + Math.floor((j + offset) / 7),
        y = ((offset + j) % 7) + 2
      if ((j === 0 || dt.getUTCDate() === 1) && x - start >= 2 && x <= cols) {
        cell(x, 1, `${dt.getUTCMonth() + 1}月`, 'month')
        start = x
      }
      let el = cell(x, y, '', `heat s${v ? Math.min(5, Math.ceil(v / 47000)) : 0}`)
      const label = `${dayLabel(n, true)} · ${fmt(v)} Tokens`
      el.setAttribute('aria-label', label)
      el.onpointerenter = () => txt('#day-tip', label)
    })
    cal.onpointerleave = () => txt('#day-tip', '每日 Token 用量')
  }
  function render() {
    let d = data(),
      f = state.filterWork || 0
    txt('#profile-name-label', state.name || 'Linlang')
    txt('#display', state.name || 'Linlang')
    if (state.picture && $('.portrait')) {
      $('.portrait').src = state.picture
    }
    if ($('#calendar')) {
      calendar()
      all('.project').forEach((b, j) => {
        let p = d.projects[j]
        b.hidden = !p.show
        b.setAttribute('aria-label', `查看 ${p.title}`)
        $('img', b).src = source(p.image)
        txt($('b', b), p.title)
        txt($('small', b), p.sub)
        b.classList.toggle('current', i === 60 && j === idx())
      })
      let noProjects = d.projects.every((x) => !x.show)
      if (noProjects && !$('.empty-proj')) {
        let hint = document.createElement('small')
        hint.className = 'empty-proj'
        txt(hint, '从自定义展示中选择项目。')
        $('.gallery').append(hint)
      }
      all('.work').forEach((b, j) => (b.hidden = !d.works[j] || (!!f && f !== j + 1)))
      press('[data-cmd=category]', f)
    }
    if (i === 51) {
      bars($('.trend'), total.current)
      all('.projreport').forEach((el, j) => spark($('.spark', el), projects[j].days))
    }
    if (i === 52) {
      $('#profile-name').value = state.name || 'Linlang'
      $('#profile-name').maxLength = 22
      let pic = state.picture || images[0]
      $('.portrait').src = pic
      press('.avatars button', images.indexOf(pic))
      $('#profile-name').oninput = (e) => txt('#profile-name-label', e.target.value)
    }
    if (i === 53 || i === 54) {
      all('.arrangement').forEach((el, j) => {
        let p = d.projects[j]
        $('img', el).src = source(p.image)
        txt($('b', el), p.title)
        txt($('small', el), p.sub)
        $('.switch', el).setAttribute('aria-checked', p.show)
        $('.switch', el).setAttribute('aria-label', `展示 ${p.title}`)
        for (let [k, t] of [
          ['.edit-card', '编辑'],
          ['[data-cmd=up]', '上移'],
          ['[data-cmd=down]', '下移']
        ]) {
          let b = $(k, el)
          b.setAttribute('aria-label', `${t} ${p.title}`)
          if (b.title) {
            b.title = t + ' ' + p.title
          }
        }
        $('[data-cmd=up]', el).disabled = !j
        $('[data-cmd=down]', el).disabled = j === 2
        el.classList.toggle('active', i === 54 && idx() === j)
        el.ondragstart = (e) => e.dataTransfer.setData('text/plain', j)
        el.ondragover = (e) => e.preventDefault()
        el.ondrop = (e) => {
          e.preventDefault()
          let val = e.dataTransfer.getData('text/plain')
          if (/^[012]$/.test(val)) {
            move(+val, j)
          }
        }
      })
      all('[data-key^=creation]').forEach((e, j) => e.setAttribute('aria-checked', d.works[j]))
      all('.sample').forEach((el, j) => {
        let p = d.projects[j]
        el.hidden = !p.show
        $('img', el).src = source(p.image)
        txt($('b', el), p.title)
        txt($('small', el), p.sub)
      })
      all('.creation').forEach((el, j) => (el.hidden = !d.works[j]))
    }
    if (i === 54) {
      let p = chosen()
      $('#project-name').value = p.title
      $('#project-caption').value = p.sub
      $('#project-name').maxLength = 22
      $('#project-caption').maxLength = 40
      $('.cover').src = source(p.image)
      press('.thumbs button', p.image - 4)
      $('.inspector .trail').firstChild.nodeValue = p.source
    }
    if (i === 60) {
      let p = chosen()
      $('.cover').src = source(p.image)
      txt('#project-title', p.title)
      txt('#caption', p.sub)
      $('aside [data-go="40"] .trail').firstChild.nodeValue =
        `~/Projects/${p.source.replaceAll(' ', '-').toLowerCase()}`
      bars($('.trend'), projects.find((x) => x.v === p.source).days)
    }
  }
  hooks.push(render)
  function move(j, k) {
    let a = draft().projects,
      orig = chosen()
    a.splice(k, 0, a.splice(j, 1)[0])
    state.selected = a.indexOf(orig)
    render()
    save()
  }
  let selectedImage, selectedSource
  const file = $('#file')
  file.onchange = async () => {
    let f = file.files[0]
    if (!f) {
      return
    }
    try {
      let bitmap = await createImageBitmap(f),
        c = document.createElement('canvas'),
        w = i === 52 ? 128 : 640
      c.width = w
      c.height = Math.min(w * 2, Math.max(1, (w * bitmap.height) / bitmap.width))
      c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height)
      bitmap.close()
      const resized = c.toDataURL('image/webp', 0.78)
      if (resized.length > 125000) {
        return notify('请使用更小的图片')
      }
      selectedImage = resized
      $(i === 52 ? '.portrait' : '.cover').src = selectedImage
      press(i === 52 ? '.avatars button' : '.thumbs button', -1)
    } catch {
      notify('请选择有效图片')
    }
  }
  events.push(({ e, b, j, t, l, a }) => {
    if (a === 'span') {
      choose(b, ['过去一年', '近 6 个月', '近 90 天'], 4 - (state.span ?? 4), (k) => {
        state.span = 4 - k
        calendar()
      })
    }
    if (t === 55 && !b.dataset.setting) {
      state.stats = {
        period: l === '查看使用分析' ? (state.span ?? 4) : 1,
        filter: null,
        sort: 0,
        descending: true,
        page: 0
      }
    }
    if (t === 64) {
      state.stats = {
        period: 1,
        filter: [2, i === 60 ? projects.find((x) => x.v === chosen().source).id : j],
        sort: 0,
        page: 0,
        descending: true
      }
    }
    if (t === 64 && l === '查看项目用量' && i !== 60) {
      state.stats.filter = null
    }
    if (t === 60) {
      state.selected = j
    }
    if (t === 46) {
      state.skill = 0
    }
    if (t === 50) {
      state.server = 1
    }
    if (t === 56) {
      state.plugin = 0
    }
    if (a === 'category') {
      state.filterWork = j
      render()
    }
    if (a === 'avatar') {
      selectedImage = images[j]
      $('.portrait').src = selectedImage
      press('.avatars button', j)
    }
    if (a === 'upload') {
      file.click()
    }
    if (i === 52 && l === '保存更改') {
      let v = $('#profile-name').value.trim()
      if (!v) {
        e.preventDefault()
        return notify('请输入名称')
      }
      state.name = v
      if (selectedImage) {
        state.picture = selectedImage
      }
    }
    if (t === 53 && i !== 54) {
      state.draft = structuredClone(base())
    }
    if (t === 54) {
      if (i === 60) {
        state.draft = structuredClone(base())
      } else {
        state.selected = j
      }
    }
    if (a === 'up' || a === 'down') {
      let k = +b.closest('.arrangement').dataset.index
      move(k, a === 'up' ? k - 1 : k + 1)
    }
    if (a === 'toggle') {
      let k = b.dataset.key,
        idx = +k.slice(-1)
      if (k.startsWith('project')) {
        draft().projects[idx].show = !draft().projects[idx].show
      } else {
        draft().works[idx] = !draft().works[idx]
      }
      render()
    }
    if (i === 53 && t === 51) {
      if (l === '保存展示') {
        state.portfolio = draft()
      }
      delete state.draft
    }
    if (a === 'cover') {
      selectedImage = j + 4
      $('.cover').src = images[j + 4]
      press('.thumbs button', j)
    }
    if (a === 'source') {
      choose(
        b,
        info.allNames[2].slice(0, 3),
        info.allNames[2].indexOf(selectedSource || chosen().source),
        (_, v) => {
          selectedSource = v
          $('.inspector .trail').firstChild.nodeValue = v
        }
      )
    }
    if (i === 54 && l === '保存卡片') {
      let title = $('#project-name').value.trim()
      if (!title) {
        e.preventDefault()
        return notify('请填写项目名称')
      }
      Object.assign(chosen(), {
        title,
        sub: $('#project-caption').value.trim(),
        image: selectedImage ?? chosen().image,
        source: selectedSource ?? chosen().source
      })
    }
  })
})(ui)

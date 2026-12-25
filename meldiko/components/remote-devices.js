function createRemoteDevices(api, controls) {
  const { main, hosts, ic, esc, fill, line, stack, toast, render } = api
  const { action, status, glyph, recent, store, local } = controls
  const initial = hosts.map(([name]) => name)
  const devices = () => (store().devices ??= { names: [...initial], removed: [] })
  const visible = (id) => !devices().removed.includes(id)
  const ids = () => hosts.map((_, i) => i).filter(visible)
  let selected = null
  let anchor
  let stage = ''
  let draft = ''
  let invitation = ''
  let expires = 0
  let timer
  function sync() {
    hosts.length = initial.length
    devices().names.forEach((name, i) => {
      if (!hosts[i]) hosts.push([name, '远程', '18 ms', 'Monitor', 'Workspace', 'main', '项目概览'])
      hosts[i][0] = name
    })
  }
  function rows() {
    return ids()
      .map((i) => {
        const name = hosts[i][0]
        const current = api.host === i
        const state = status(i)
        const more =
          i === local ? '' : action('manage:' + i, ic('Ellipsis', 16), 'ib hd-more', '管理 ' + name)
        return `<div class="fl hd-row ${current ? 'cur' : ''}" data-device="${i}">
        ${api.btn(
          'host:' + i,
          glyph(i) +
            stack(esc(name), esc(recent(i))) +
            fill +
            `<small class="rx-lag ${state === '离线' ? 'orange' : ''}">${state}</small>` +
            (current ? ic('Check', 14) : ''),
          'mi rx-host'
        )}
        ${more}</div>`
      })
      .join('')
  }
  function hideMenu() {
    main.querySelector('.hd-menu')?.remove()
    anchor?.classList.remove('hd-selected')
    anchor = null
    selected = null
  }
  function menu(id, el) {
    hideMenu()
    selected = id
    anchor = el
    el.classList.add('hd-selected')
    const option = (op, icon, name, tone = '') => action(op, ic(icon, 15) + name, 'mi ' + tone)
    const remote = id !== local
    const lost = status(id) === '离线'
    main.insertAdjacentHTML(
      'beforeend',
      `<div class="pop hd-menu" role="menu" aria-label="设备管理">
      <div class="caption-label el">${esc(hosts[id][0])}</div>
      ${option('edit-name', 'Pencil', '编辑名称')}
      ${option('info:' + id, 'Monitor', '设备详情')}
      ${remote ? option((lost ? 'retry:' : 'disconnect:') + id, lost ? 'RotateCw' : 'Link2', lost ? '重新连接' : '断开连接') : ''}
      ${remote ? '' : option('pair', 'Smartphone', '连接手机') + option('authorized', 'ShieldCheck', '已授权设备') + option('access', store().pausedAccess ? 'Link2' : 'Check', '允许远程访问')}
      ${remote ? line + option('delete-host', 'Trash2', '移除远程设备', 'hd-red') : ''}
    </div>`
    )
    const popup = main.querySelector('.hd-menu')
    popup.querySelectorAll('button').forEach((button) => button.setAttribute('role', 'menuitem'))
    const rect = main.getBoundingClientRect()
    const item = el.getBoundingClientRect()
    popup.style.left =
      Math.min(
        ((item.right - rect.left) * main.offsetWidth) / rect.width + 10,
        main.offsetWidth - popup.offsetWidth - 12
      ) + 'px'
    popup.style.top =
      Math.max(
        10,
        Math.min(
          ((item.top - rect.top) * main.offsetHeight) / rect.height,
          main.offsetHeight - popup.offsetHeight - 12
        )
      ) + 'px'
    popup.querySelector('button').focus({ preventScroll: true })
  }
  let target
  function open(next) {
    hideMenu()
    clearTimeout(timer)
    stage = next
    render()
    const sheet = main.querySelector('.hd-sheet')
    const field = sheet?.querySelector('input')
    if (field) field.select()
    else sheet?.querySelector('footer button')?.focus()
  }
  function modal() {
    if (!stage) return ''
    if (stage === 'add-host') {
      return `<div class="ba-shade hd-shade"><section class="ba-sheet rx-dialog hd-sheet" role="dialog" aria-label="添加远程设备">
      <header class="fl">${ic('Monitor', 17)}<b>添加远程设备</b>${fill}${action('hd-close', ic('X', 16), 'ib', '关闭')}</header>
      <div class="ba-form"><div class="fl ts-ready">${ic('CircleCheck', 16, 'green')}Tailscale 已连接${fill}${action('discover', ic('RefreshCcw', 15), 'ib', '刷新')}</div>
      <p>在目标电脑右键本机，开启「允许远程访问」。</p>
      ${devices().names.includes('Build Server') ? '<p>暂无可添加的电脑</p>' : `<div class="fl hd-identity">${ic('Monitor', 18)}${stack('Build Server', 'Linux · 100.85.21.4')}${fill}${action('connect', '连接', 'contrast')}</div>`}
      </div><footer class="fl">${action('address', '手动输入地址', 'ba-link')}${fill}${action('legacy', '使用邀请', 'ba-link')}</footer></section></div>`
    }
    const add = stage === 'legacy' || stage === 'address'
    const verify = stage === 'verify-host'
    const remove = stage === 'delete-host'
    const title = add
      ? '添加远程设备'
      : verify
        ? '核对配对信息'
        : remove
          ? '移除远程设备'
          : '编辑设备名称'
    const commit = remove ? '确认移除' : add ? '下一步' : verify ? '模拟远端批准' : '保存'
    const name = esc(draft)
    const identity =
      (verify || remove) &&
      `<div class="hd-identity fl">${verify ? ic('Monitor', 20) : glyph(target, 20)}${stack(name, verify ? 'Linux · 远程主机' : target === api.host ? '当前设备' : '远程设备')}${fill}</div>`
    let content
    if (remove) {
      content =
        identity +
        `<p>${target === api.host ? '删除后将切回本机' : '此操作仅移除本机保存的连接'}。远端文件和任务会保留，再次连接需要重新配对。</p>`
    } else if (verify) {
      content =
        identity +
        '<p>在远端核对请求来自 MacBook Pro，确认两端校验码一致后再批准。配对后可查看项目、发送消息和处理审批。</p><div class="hd-code">348  216</div><small class="mut" data-hd-time></small>'
    } else {
      content = `<label class="ba-field">设备名称<input id="hd-name" maxlength="32" autocomplete="off" placeholder="例如：工作室主机" value="${name}"></label>`
      if (stage === 'address')
        content =
          '<label class="ba-field">Tailscale 地址<input id="hd-name" value="build-server" /></label>'
      else
        content += add
          ? `<label class="ba-field"><span class="fl">一次性邀请${fill}${action('example-host', '填入示例', 'ba-link')}</span><input id="hd-invite" autocomplete="off" placeholder="粘贴远端 Nexus 生成的邀请" value="${esc(invitation)}"></label><p>设计预览仅使用示例邀请，请勿粘贴真实凭据。</p>`
          : '<p>仅更改本机显示的名称。</p>'
    }
    return `<div class="ba-shade hd-shade"><section class="ba-sheet rx-dialog hd-sheet" role="dialog" aria-modal="true" aria-label="${title}">
      <header class="fl">${ic(remove ? 'Trash2' : verify ? 'ShieldCheck' : add ? 'Monitor' : 'Pencil', 17)}<b>${title}</b>${fill}${action('hd-close', ic('X', 16), 'ib', '关闭')}</header>
      <div class="ba-form">${content}<div class="hd-red" role="alert"></div></div>
      <footer class="fl">${action(verify ? 'hd-back' : 'hd-close', verify ? '上一步' : '取消', 'quiet')}${action('hd-save', commit, remove ? 'ba-danger' : 'contrast')}</footer>
    </section></div>`
  }
  function after() {
    clearTimeout(timer)
    if (stage !== 'verify-host') return
    function tick() {
      const left = Math.ceil((expires - Date.now()) / 1000)
      const hint = main.querySelector('[data-hd-time]')
      if (!hint) return
      hint.textContent =
        left > 0 ? '等待远端批准 · ' + left + ' 秒后过期' : '邀请已过期，请返回上一步获取新邀请。'
      if (left > 0) timer = setTimeout(tick, 1000)
      else main.querySelector('[data-rx="hd-save"]').disabled = true
    }
    tick()
  }
  const example = 'NEXUS-DEMO-7K4P'
  function save() {
    const warn = (msg) => {
      main.querySelector('.hd-sheet [role=alert]').textContent = msg
    }
    if (stage === 'delete-host') {
      devices().removed.push(target)
      stage = ''
      if (api.host === target) api.backToLocal()
      render()
      return toast('已从本机删除设备')
    }
    if (stage === 'address') {
      draft = 'Build Server'
      expires = Date.now() + 120000
      return open('verify-host')
    }
    if (stage !== 'verify-host') {
      draft = main.querySelector('#hd-name').value.trim()
      if (!draft || /[<>&"']/u.test(draft)) return warn('请输入有效的设备名称')
      if (ids().some((i) => i !== target && hosts[i][0].toLowerCase() === draft.toLowerCase()))
        return warn('设备名称已存在，请换一个名称')
      if (stage === 'legacy') {
        invitation = main.querySelector('#hd-invite').value.trim()
        if (invitation !== example) return warn('请点击「填入示例」使用预览邀请')
        expires = Date.now() + 120000
        return open('verify-host')
      }
      devices().names[target] = draft
    } else {
      if (Date.now() >= expires) return
      devices().names.push(draft)
    }
    sync()
    toast(stage === 'verify-host' ? '已添加 ' + draft : '已更新设备名称')
    open('')
  }
  function run(op, id) {
    if (op === 'connect') {
      draft = 'Build Server'
      expires = Date.now() + 120000
      open('verify-host')
    } else if (op === 'discover') toast('已刷新设备列表')
    else if (op === 'address' || op === 'legacy') open(op)
    else if (op === 'manage') {
      menu(id, main.querySelector(`[data-device="${id}"]`))
    } else if (['edit-name', 'delete-host', 'add-host'].includes(op)) {
      target = op === 'add-host' ? null : selected
      draft = target === null ? '' : hosts[target][0]
      invitation = ''
      open(op)
    } else if (op === 'example-host') {
      const field = main.querySelector('#hd-name')
      if (!field.value.trim()) field.value = 'Build Server'
      main.querySelector('#hd-invite').value = example
    } else if (op === 'hd-save') save()
    else if (op === 'hd-close') open('')
    else if (op === 'hd-back') open('add-host')
    else {
      hideMenu()
      return false
    }
    return true
  }
  main.addEventListener('contextmenu', (e) => {
    const el = e.target.closest('[data-device],.hostbtn')
    if (!el || stage) return
    e.preventDefault()
    menu(Number(el.dataset.device ?? api.host), el)
  })
  main.addEventListener(
    'pointerdown',
    (e) => {
      if (!e.target.closest('.hd-menu')) hideMenu()
      if (e.target.matches('.hd-shade')) {
        e.preventDefault()
        open('')
      }
    },
    true
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing) return
      const popup = main.querySelector('.hd-menu')
      const sheet = main.querySelector('.hd-sheet')
      if (!popup && !sheet) {
        const item = e.target.closest?.('[data-device],.hostbtn')
        if (item && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
          e.preventDefault()
          menu(Number(item.dataset.device ?? api.host), item)
        }
        return
      }
      if (e.key === 'Escape') {
        if (popup) {
          const previous = anchor
          hideMenu()
          const restore = previous?.querySelector('.hd-more,button') ?? previous
          restore?.focus({ preventScroll: true })
        } else open('')
      } else if (sheet && e.key === 'Enter' && e.target.matches('input')) save()
      else if (e.key === 'Tab' || (popup && ['ArrowDown', 'ArrowUp'].includes(e.key))) {
        const items = [...(popup || sheet).querySelectorAll('button:enabled,input')]
        const offset = e.shiftKey || e.key === 'ArrowUp' ? -1 : 1
        items[
          (items.indexOf(document.activeElement) + offset + items.length) % items.length
        ].focus()
      } else return
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true
  )
  return { sync, visible, ids, rows, modal, after, run }
}

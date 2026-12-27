;(({
  page: i,
  main,
  $,
  all,
  txt,
  state,
  hooks,
  events,
  choose,
  hide,
  press,
  notify,
  paintFlags,
  getFlag,
  save
}) => {
  const { skills, servers } = catalog
  let policies = null
  const resource = () =>
    i === 47
      ? 'import'
      : i === 49
        ? 'add'
        : i < 48
          ? 'skill-' + (state.skill ?? 0)
          : 'srv-' + (state.server ?? 1)
  function scopeName(id) {
    return state.scopes?.[state.desk?.host ?? 0]?.[id]?.name ?? '全局'
  }
  function syncScopes() {
    txt('[data-scope-label]', scopeName(resource()))
    all('.skill').forEach((row) => {
      const cell = $('.resource-scope', row)
      if (cell) cell.textContent = scopeName('skill-' + row.dataset.index)
    })
  }
  function setScope(id, value) {
    const scopes = (state.scopes ??= {})
    const host = state.desk?.host ?? 0
    ;(scopes[host] ??= {})[id] = value
    syncScopes()
  }
  function sync(keepDraft = false) {
    if (i >= 45 && i <= 47) {
      let k = state.skill ?? 0,
        s = skills[k]
      all('.skill').forEach((el) =>
        el.classList.toggle('active', k === +el.dataset.index && i !== 47)
      )
      txt('#enabled', skills.filter((v, j) => getFlag(`skill-${j}`, j !== 4)).length)
      if (i !== 47) {
        all('.skillicon').forEach((el, j) => (el.hidden = j !== k))
        txt('#skillname', s[0])
        txt('#version', `${s[1]} · v1.2.0`)
        txt('#path', `.agents/skills/${s[1]}/SKILL.md`)
        txt('#shortcut', `/${s[1]}`)
        txt('.instruction h3', s[4])
        all('.instruction li').forEach((el, j) => txt(el, s[5 + j]))
        $('aside .switch').dataset.key = `skill-${k}`
        $('aside .switch').dataset.initial = String(k !== 4)
      } else if (!keepDraft) {
        let git = !!state.sourceGit
        press('[data-cmd=source]', +git)
        let label = git ? '仓库地址' : '来源路径'
        txt('#location', label)
        $('#skill-path').setAttribute('aria-label', label)
        $('#skill-path').value = git
          ? 'https://example.com/skills/ui-review'
          : '~/Downloads/ui-review'
      }
    }
    if (i >= 48 && i <= 50) {
      let k = state.server ?? 1,
        s = servers[k],
        n = 0,
        num = 0
      all('.srv').forEach((el) => {
        const j = Number(el.dataset.index)
        if (state.serverNames?.[j]) {
          txt($('b', el), state.serverNames[j])
        }
        if (state.transport?.[j]) {
          txt($('.protocol', el), state.transport[j])
        }
        let auth = j !== 3 || state.connected,
          active = auth && getFlag(`srv-${j}`)
        el.classList.toggle('active', j === k && i !== 49)
        let badge = $('.dot', el)
        txt(badge, active ? '已连接' : auth ? '已停用' : '授权已过期')
        badge.className = `dot ${active ? 'green' : auth ? 'gray' : 'orange'}`
        if (active) {
          n++
          num += servers[j][6].split('|').length
        }
      })
      txt('#connected', n)
      txt('#tools', num)
      txt('#attention', state.connected ? 0 : 1)
      hide('#restore', !!state.connected)
      if (i === 49 && !keepDraft) {
        let local = !!state.stdio
        press('[data-cmd=transport]', +local)
        for (let [id, label, input, value] of [
          [
            'endpoint-label',
            local ? '启动命令' : '服务器地址',
            '#endpoint',
            local ? 'design-mcp' : 'https://design.example.com/mcp'
          ],
          [
            'token-label',
            local ? '环境变量' : '身份验证',
            '#auth-method',
            local ? 'MCP_TOKEN' : 'Bearer Token'
          ],
          ['token-value', local ? '变量值' : '访问令牌', '#access', '']
        ]) {
          txt(`#${id}`, label)
          $(input).setAttribute('aria-label', label)
          $(input).value = value
        }
        txt('#test-result', '等待检测')
      } else if (i !== 49) {
        all('.srvicon').forEach((el, j) => (el.hidden = j !== k))
        txt('#server', state.serverNames?.[k] || s[0])
        txt('#transport', `${state.transport?.[k] || s[4]} · ${s[1]}`)
        $('aside .switch').dataset.key = `srv-${k}`
        let tools = s[6].split('|')
        txt('.count', `${tools.length} 个工具`)
        policies ??= tools.map(
          (v, j) => state.flags[`permission-${k}-${j}`] ?? [1, 1, 1, 2, 2, 0][j] ?? 2
        )
        all('.perm').forEach((row, j) => {
          row.hidden = j >= tools.length
          if (row.hidden) {
            return
          }
          let [label, code] = tools[j].split(' '),
            v = policies[j]
          txt($('b', row), label)
          txt($('small', row), code)
          let b = $('button', row)
          b.setAttribute('aria-label', `${label}权限`)
          let badge = txt($('span', b), ['禁用', '允许', '每次询问'][v])
          badge.className = ['gray', 'green', 'orange'][v]
        })
      }
    }
    if (i === 56) {
      let k = state.plugin ?? 0
      txt('#enabled', [0, 1, 2].filter((j) => getFlag(`plugin-${j}`, j !== 2)).length)
      all('.plugin-pane').forEach((p, j) => (p.hidden = k !== j))
      all('.plugin').forEach((p, j) => p.classList.toggle('active', k === j))
      press('.swatches button', state.swatch ?? 2)
    }
    if (i >= 45 && i <= 50) syncScopes()
    paintFlags()
  }
  hooks.push(() => {
    policies = null
    sync()
  })
  events.push(({ a, b, t, l, e, j }) => {
    if (a === 'scope') {
      const options = ui.scopeTargets()
      const current = state.scopes?.[state.desk?.host ?? 0]?.[resource()]
      choose(
        b,
        options.map((v) => v.label),
        options.findIndex((v) => v.id === current?.id),
        (j) => setScope(resource(), options[j]),
        224
      )
    }
    if (t === 46) {
      state.skill = j
      if (i === 47 && l === '查看内容') {
        state.skill = 0
        setScope('skill-0', state.scopes?.[state.desk?.host ?? 0]?.import)
        setScope('import', undefined)
        state.flags['skill-0'] = getFlag('立即启用', false)
      }
    }
    if (t === 50) {
      if (j === 3 && !state.connected) {
        e.preventDefault()
        return notify('请先重新连接 GitHub')
      }
      state.server = j
      if (i === 49 && l === '查看工具') {
        state.server = 1
        setScope('srv-1', state.scopes?.[state.desk?.host ?? 0]?.add)
        setScope('add', undefined)
        state.serverNames ??= {}
        state.transport ??= {}
        state.serverNames[1] = $('#server-name').value.trim() || '设计资源'
        state.transport[1] = state.stdio ? 'stdio' : 'HTTP'
      }
    }
    if (a === 'toggle' || a === 'plugin') {
      if (b.closest('.plugin')) {
        state.plugin = +b.closest('.plugin').dataset.index
      }
      sync(true)
    }
    if (a === 'source') {
      state.sourceGit = j === 1
      sync()
    }
    if (a === 'transport') {
      state.stdio = j === 1
      sync()
    }
    if (a === 'test') {
      if (i === 49) {
        if (!$('#endpoint').value.trim()) {
          return notify('请填写连接信息')
        }
        txt('#test-result', '已连接，发现 6 个工具')
        notify('测试通过 · 模拟连接')
      } else {
        notify('检查完成 · ' + $('#connected').textContent + ' 台服务器可用')
      }
    }
    if (a === 'reconnect') {
      state.connected = true
      sync(true)
      notify('已恢复连接 · 演示')
    }
    if (a === 'permission') {
      choose(
        b,
        ['禁用', '允许', '每次询问'],
        policies[j],
        (v) => {
          policies[j] = v
          sync()
        },
        146
      )
    }
    if (l === '保存权限') {
      policies.forEach((v, k) => (state.flags['permission-' + (state.server ?? 1) + '-' + k] = v))
    }
    if (a === 'swatch') {
      txt('#hex', l)
      state.swatch = j
      sync()
    }
  })
})(ui)

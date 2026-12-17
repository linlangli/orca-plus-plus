;(({ page: i, $, all, txt, state, press, hide, events, hooks, getFlag, notify }) => {
  const initial = { 59: 0, 57: 1, 58: 2 }
  const show = (k) => {
    all('.demo').forEach((el, j) => (el.hidden = k !== j))
    all('.controls').forEach((el, j) => el.classList.toggle('current', k === j))
    press('.tabs [data-cmd=example]', k)
    const send = getFlag('Enter 发送')
    txt('#send-key', send ? 'Enter' : '⌘ + Enter')
    txt('#wrap-key', send ? 'Shift + Enter' : 'Enter')
    $('.traffic').classList.toggle('over', getFlag('悬停窗口按钮'))
    $('.talk').classList.toggle('fresh', !getFlag('恢复会话'))
    let d = txt('.notify-state .dot', getFlag('审批通知') ? '已开启' : '已关闭')
    d.className = `dot ${getFlag('审批通知') ? 'green' : 'gray'}`
    txt('#open-method', getFlag('优先内置') ? '内置浏览器' : '系统默认浏览器')
    hide('#newtab', !getFlag('新标签页'))
    txt('#scope', getFlag('隔离') ? '仅 Field Notes' : '所有项目')
    txt('#records', getFlag('清除浏览记录', false) ? '关闭时清除' : '保留')
    hide('#guide', !getFlag('对齐辅助线'))
    hide('#size-badge', !getFlag('选区尺寸'))
    txt('#snap', getFlag('自动吸附', false) ? '已开启' : '已关闭')
    txt('#attach', getFlag('画布上下文') ? '画板和选区' : '不附带选区')
  }
  hooks.push(() => {
    if (i in initial) {
      show(i === 59 ? (state.section ?? 0) : initial[i])
    }
  })
  events.push(({ a, b, j }) => {
    if (i in initial && ['toggle', 'example'].includes(a)) {
      state.section = a === 'toggle' ? +b.closest('.controls').dataset.index : j
      show(state.section)
    }
    if (a === 'refresh') {
      let code = String(Math.floor(Math.random() * 900000) + 100000)
      all('.code span').forEach((n, j) => txt(n, code[j]))
      notify('示例配对码已更新')
    }
  })
})(ui)

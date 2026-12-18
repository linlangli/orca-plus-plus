;(({ all, txt, events, notify }) => {
  events.push(({ a }) => {
    if (a === 'refresh') {
      let code = String(Math.floor(Math.random() * 900000) + 100000)
      all('.code span').forEach((n, j) => txt(n, code[j]))
      notify('示例配对码已更新')
    }
  })
})(ui)

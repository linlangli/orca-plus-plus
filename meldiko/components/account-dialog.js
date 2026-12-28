;(() => {
  const veil = document.querySelector('.account-veil')
  const refresh = veil.querySelector('#refresh-accounts')
  const close = veil.querySelector('[data-action="close-accounts"]')
  function dismiss() {
    const button = close.getClientRects().length
      ? close
      : veil.querySelector('[data-action="close-add"]')
    button.click()
  }
  document.querySelector('#mock').inert = true
  refresh.addEventListener('click', () => {
    refresh.disabled = true
    setTimeout(() => {
      refresh.disabled = false
    }, 750)
  })
  veil.addEventListener('click', (e) => {
    if (e.target === veil) dismiss()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') dismiss()
  })
})()

;(() => {
  const form = document.querySelector('#account-form')
  const providers = form.querySelectorAll('[data-provider]')
  const [endpoint, key, models] = form.querySelectorAll('#api-fields input')
  const methods = form.querySelector('#auth-method')
  const submit = form.querySelector('button[type=submit]')
  function select(items, selected) {
    for (const item of items) {
      item.setAttribute('aria-pressed', String(item === selected))
    }
  }
  let current = 0
  function choose(index, useKey = false) {
    current = index
    const relay = index === 3
    const agy = index === 2
    const api = relay || useKey
    select(providers, providers[index])
    icons[0].replaceChildren(providers[index].firstElementChild.cloneNode(true))
    methods.hidden = relay
    form.querySelector('#relay-method').hidden = !relay
    select(methods.children, methods.children[Number(useKey)])
    key.parentElement.hidden = !api
    endpoint.hidden = models.hidden = agy
    endpoint.value = ['https://api.openai.com/v1', 'https://api.anthropic.com', '', ''][index]
    key.placeholder = agy ? 'Gemini API Key' : 'API Key'
    key.value = models.value = ''
    submit.textContent = api ? '添加账户' : '添加并登录'
    const note = form.querySelector('#method-note')
    note.hidden = !api && index === 0
    note.textContent = agy
      ? '使用本机 agy，账户独立保存，模型和推理等级自动读取。'
      : !api
        ? '通过本机 Claude Code 打开浏览器，登录 Claude 订阅账户。'
        : relay
          ? '按模型自动选择 Claude Code、Gemini CLI 或 Codex。'
          : '密钥保存在本机专用目录，消息将发往填写的地址。'
  }
  providers.forEach((button, index) =>
    button.addEventListener('click', () => {
      if (current !== index) choose(index)
    })
  )
  Array.from(methods.children).forEach((button, index) =>
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') !== 'true') choose(current, !!index)
    })
  )
  const icons = form.querySelectorAll('.custom-icons button')
  for (const button of icons) {
    button.addEventListener('click', () => select(icons, button))
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    form.reset()
    choose(0)
    form.querySelector('[data-action="cancel-add"]').click()
  })
})()

function renderAccountRows(info, accounts, preferred) {
  const rows = document.querySelector('#account-rows')
  const marks = document.querySelectorAll('#account-form [data-provider]')
  rows.replaceChildren()
  for (const [i, [name, plan]] of accounts.entries()) {
    const brand = info.brands[i]
    const row = document.createElement('button')
    row.type = 'button'
    row.className = 'account-item'
    row.dataset.act = 'page:accounts:' + i
    row.innerHTML = `<span class="identity"><span class="account-avatar"></span>
      <span class="account-name">${name}</span>${i === preferred ? '<small>默认</small>' : ''}</span>
      <span class="account-plan">${plan}</span><span class="account-limits"></span>`
    const avatar = row.querySelector('.account-avatar')
    avatar.append(marks[brand].firstElementChild.cloneNode(true))
    avatar.title = brand === 3 ? '已配置' : '已连接'
    const label = row.querySelector('.account-name')
    label.title = [label.textContent, info.emails[i]].filter(Boolean).join(' · ')
    row.querySelector('.account-plan').title = plan
    const limits = row.querySelector('.account-limits')
    function limit(period, value, reset) {
      if (!value) return
      const unit = document.createElement('span')
      unit.title = [period, value, reset].filter(Boolean).join(' · ')
      const amount = document.createElement('b')
      amount.textContent = value.replace('剩余 ', '')
      if (value.includes('%') && Number.parseFloat(amount.textContent) < 20)
        amount.className = 'low'
      unit.append(period, amount)
      limits.append(unit)
    }
    const balance = info.quota[i]
    limit(brand === 3 || balance === '未提供' ? '' : info.buckets[i], balance, info.resets[i])
    limit(brand === 2 ? 'Claude' : '每周', info.altQuota[i], info.altReset[i])
    rows.append(row)
  }
}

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
  const google = form.querySelector('#google-choice')
  const submit = form.querySelector('button[type=submit]')
  function select(items, selected) {
    for (const item of items) {
      item.setAttribute('aria-pressed', String(item === selected))
    }
  }
  function choose(index, useKey = false) {
    select(providers, providers[index])
    icons[0].replaceChildren(providers[index].firstElementChild.cloneNode(true))
    const api = index > 1
    google.hidden = index !== 1
    select(google.children, google.children[Number(useKey)])
    key.parentElement.hidden = !api && !useKey
    endpoint.hidden = models.hidden = !api
    endpoint.value = ['', '', 'https://api.openai.com/v1', 'https://api.anthropic.com', ''][index]
    key.value = models.value = ''
    submit.textContent = api || useKey ? '添加账户' : '添加并登录'
  }
  providers.forEach((button, index) => button.addEventListener('click', () => choose(index)))
  Array.from(google.children).forEach((button, index) =>
    button.addEventListener('click', () => choose(1, !!index))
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

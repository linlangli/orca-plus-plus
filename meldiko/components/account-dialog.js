;(() => {
  const veil = document.querySelector('.account-veil')
  const refresh = veil.querySelector('#refresh-accounts')
  const close = veil.querySelector('[data-action="close-accounts"]')
  document.querySelector('#mock').inert = true
  refresh.addEventListener('click', () => {
    refresh.disabled = true
    setTimeout(() => {
      refresh.disabled = false
    }, 750)
  })
  veil.addEventListener('click', (e) => {
    if (e.target === veil) close.click()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close.click()
  })
})()

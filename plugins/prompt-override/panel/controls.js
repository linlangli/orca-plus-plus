export const get = (id) => document.getElementById(id)
export const call = (name, input) => window.orca.plugin.request(name, input, { timeoutMs: 15000 })
export const list = (raw) => [
  ...new Set(
    raw
      .split(/[,，\n]+/)
      .map((word) => word.trim())
      .filter(Boolean)
  )
]

export const labels = {
  codex: 'Codex',
  'claude-code': 'Claude Code',
  'claude-desktop': 'Claude Desktop',
  'gemini-cli': 'Gemini CLI',
  opencode: 'OpenCode',
  workbuddy: 'WorkBuddy',
  antigravity: 'Antigravity',
  auto: '自动识别',
  unknown: '未识别'
}
export function field(row) {
  return (id) => row.querySelector(`[data-field="${id}"]`)
}

export function message(text = '', error = false) {
  const status = get('message')
  status.hidden = !text
  status.textContent = text
  status.classList.toggle('error', error)
}

export function report(error) {
  message(error.message || '操作失败，请重新读取。', true)
}

export function action(button, fn) {
  button.onclick = async () => {
    button.disabled = true
    message()
    try {
      await fn()
    } catch (error) {
      report(error)
    } finally {
      button.disabled = false
    }
  }
}

export function ask(text, confirm, fn) {
  get('question').textContent = text
  get('yes').textContent = confirm
  get('confirm').hidden = false
  get('no').onclick = () => {
    get('confirm').hidden = true
  }
  action(get('yes'), async () => {
    get('confirm').hidden = true
    await fn()
  })
}

export function dirty() {
  get('dirty').textContent = '未保存'
  get('dirty').dataset.pending = 'true'
  message()
}

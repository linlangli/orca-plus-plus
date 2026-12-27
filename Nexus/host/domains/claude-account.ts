import { runProcess } from '../../core/packages/process-host/src/run-process'
import { claudeSpec } from '../adapters/orca/claude-process'
import type { AccountAction, AccountState } from '../../protocol/account'
const pending: AccountState = { status: 'pending', label: 'Anthropic', userCode: '' }
const failed: AccountState = {
  status: 'unavailable',
  label: 'Anthropic',
  detail: 'Claude Code 授权失败，请检查本机安装和网络后重试。'
}
const signedOut: AccountState = { status: 'signedOut', label: '未登录', detail: 'Anthropic' }

export class ClaudeAccount {
  private flow?: { abort: AbortController; done: Promise<void> }
  private loginFailed = false
  constructor(private home: string) {}
  get pending() {
    return !!this.flow
  }
  async close() {
    const flow = this.flow
    flow?.abort.abort()
    await flow?.done
  }
  private command(args: string[], signal?: AbortSignal) {
    return runProcess({
      ...claudeSpec(this.home),
      args: ['auth', ...args],
      signal,
      timeoutMs: signal ? 300000 : 15000,
      maxOutputBytes: 16384
    })
  }
  async logout() {
    const result = await this.command(['logout'])
    if (result.code !== 0) {
      throw new Error('Claude Code 退出登录失败，请重试')
    }
  }
  async run(action: AccountAction): Promise<AccountState> {
    if (action === 'cancel') {
      await this.close()
      this.loginFailed = false
      return signedOut
    }
    if (this.flow) {
      return pending
    }
    if (action === 'login') {
      this.loginFailed = false
      const abort = new AbortController()
      const done = this.command(['login', '--claudeai'], abort.signal)
        .then(
          (result) => {
            this.loginFailed = result.code !== 0
          },
          () => {
            this.loginFailed = true
          }
        )
        .finally(() => {
          this.flow = undefined
        })
      this.flow = { abort, done }
      return pending
    }
    if (this.loginFailed) {
      this.loginFailed = false
      return failed
    }
    try {
      const state = await this.command(['status', '--json'])
      const info = JSON.parse(state.stdout)
      if (info.loggedIn === false) {
        return signedOut
      }
      if (state.code === 0 && info.loggedIn === true) {
        return {
          status: 'signedIn',
          label: typeof info.email === 'string' && info.email ? info.email : 'Claude',
          detail: 'Anthropic'
        }
      }
    } catch {
      return failed
    }
    return failed
  }
}

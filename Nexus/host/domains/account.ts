import { realpathSync } from 'node:fs'
import { z } from 'zod'
import { HOST_ACCOUNT_SIGN_IN_OWNER_SILENCE_MS } from '../../core/shared/agent-accounts/host-account-sign-in-types'
import { readRecord, readString } from '../../core/main/codex/app-server/codex-item-field-readers'
import {
  accountState,
  isLogin,
  isCodexBrowserUrl,
  deviceLoginUrl,
  type AccountAction,
  type AccountState
} from '../../protocol/account'
import { ExpiredLogin, startCodexServer } from '../adapters/orca/codex-stdio'

type Frame = Record<string, unknown>
const unavailable = (detail: string): AccountState => ({
  status: 'unavailable',
  label: '无法确认账户',
  detail
})
const signedOut: AccountState = { status: 'signedOut', label: '未登录' }
const readFailure = unavailable('请确认已安装 Codex CLI，检查网络后再刷新。')
const plans = new Map([
  ['free', 'Free'],
  ['go', 'Go'],
  ['plus', 'Plus'],
  ['pro', 'Pro'],
  ['prolite', 'Pro Lite'],
  ['promax', 'Pro Max'],
  ['business', 'Business'],
  ['self_serve_business_prolite', 'Business'],
  ['team', 'Team'],
  ['enterprise', 'Enterprise'],
  ['edu', 'Edu']
])

function identity(result: Frame): AccountState {
  const account = readRecord(result.account)
  if (account.type === 'chatgpt' && result.requiresOpenaiAuth === true) {
    const email = z.email().max(254).safeParse(account.email)
    const plan = plans.get(String(account.planType))
    return {
      status: 'signedIn',
      label: email.success ? email.data : 'ChatGPT',
      detail: plan ? `ChatGPT ${plan}` : 'ChatGPT'
    }
  }
  if (
    result.requiresOpenaiAuth === false ||
    ['apiKey', 'gcp', 'amazonBedrock'].includes(String(account.type))
  ) {
    return {
      status: 'external',
      label: '外部配置',
      detail: 'Codex 正在使用已有配置，Nexus 会保留当前连接。'
    }
  }
  return result.account === null && result.requiresOpenaiAuth === true ? signedOut : readFailure
}

function attempt(directory: string, action: AccountAction) {
  const login = isLogin(action)
  const usage = action === 'usage' || action === 'secondary'
  const browser = action === 'login'
  const type = browser ? 'chatgpt' : 'chatgptDeviceCode'
  const home = realpathSync.native(directory)
  const prompt = Promise.withResolvers<AccountState>()
  const rpc = startCodexServer(home, receive)
  let loginId: string | undefined
  let localLogin = false
  function offline() {
    return localLogin
      ? unavailable('本机已登录 ChatGPT，暂时无法连接服务。请检查代理后刷新。')
      : readFailure
  }
  let result = readFailure
  let phase: 'starting' | 'waiting' | 'verifying' | 'finished' = 'starting'
  let timer = setTimeout(
    () => finish(localLogin ? offline() : unavailable('Codex 响应超时，请刷新重试。')),
    login ? 30_000 : 20_000
  )
  const done = rpc.done
    .catch((error) => {
      result =
        error instanceof ExpiredLogin
          ? { status: 'signedOut', label: '登录已失效', detail: error.message }
          : offline()
    })
    .then(async () => {
      phase = 'finished'
      clearTimeout(timer)
      try {
        await rpc.close()
      } catch {
        return unavailable('无法确认 Codex 已退出，请检查主机状态。')
      }
      return result
    })

  function finish(state: AccountState) {
    phase = 'finished'
    clearTimeout(timer)
    result = state
    rpc.settle()
  }

  function begin(frame: Frame) {
    const page = readString(frame, browser ? 'authUrl' : 'verificationUrl')
    const state = accountState.safeParse({
      status: 'pending',
      label: '等待授权',
      url: page,
      userCode: browser ? '' : frame.userCode
    })
    const id = readString(frame, 'loginId')
    const valid = browser ? isCodexBrowserUrl(page) : page === deviceLoginUrl && frame.userCode
    if (frame.type !== type || !id || !valid || !state.success) {
      finish(unavailable('Codex 未返回有效的官方授权页面，请检查 CLI 版本。'))
      return
    }
    loginId = id
    phase = 'waiting'
    clearTimeout(timer)
    timer = setTimeout(() => cancel(true), HOST_ACCOUNT_SIGN_IN_OWNER_SILENCE_MS)
    prompt.resolve(state.data)
  }

  function verify(fallback: AccountState) {
    rpc.request('account/read', { refreshToken: false }, (reply) => {
      const account = identity(reply)
      finish(account.status === 'signedOut' ? fallback : account)
    })
  }

  function nextStage() {
    phase = 'verifying'
    clearTimeout(timer)
    timer = setTimeout(() => finish(readFailure), 6500)
  }

  function cancel(expired = false) {
    if (phase === 'waiting') {
      nextStage()
      rpc.request('account/login/cancel', { loginId }, () => {
        if (expired) {
          finish(unavailable('授权已超时，请刷新后重试。'))
        } else {
          verify(signedOut)
        }
      })
    } else if (phase === 'starting') {
      finish(unavailable('已停止授权，请刷新确认当前状态。'))
    }
    return done
  }

  function receive(frame: Frame) {
    if (phase !== 'waiting' || frame.method !== 'account/login/completed') {
      return
    }
    const params = readRecord(frame.params)
    if (params.loginId !== loginId) {
      return
    }
    nextStage()
    if (params.success !== true) {
      finish(
        unavailable(
          browser
            ? '浏览器授权未完成，请重试或选择设备代码。'
            : '授权未完成。请检查 ChatGPT 的设备代码登录设置后重试。'
        )
      )
      return
    }
    verify(unavailable('尚未读到已授权的 ChatGPT 账户，请刷新确认。'))
  }

  rpc.request(
    'initialize',
    {
      clientInfo: { name: 'nexus_desktop', title: 'Nexus', version: '0.0.1' }
    },
    (info) => {
      if (info.codexHome !== home) {
        finish(unavailable('Codex 未使用 Nexus 的专用目录，已中止。'))
        return
      }
      rpc.send({ method: 'initialized' })
      function inspect() {
        rpc.request('account/read', { refreshToken: false }, (reply) => {
          const account = identity(reply)
          if (login && (account.status === 'signedOut' || account.status === 'signedIn')) {
            rpc.request('account/login/start', { type }, begin)
          } else if (usage && account.status === 'signedIn') {
            rpc.request(
              'account/rateLimits/read',
              {},
              (limits) => {
                const rate = readRecord(
                  readRecord(limits.rateLimitsByLimitId).codex ?? limits.rateLimits
                )
                const windows = [rate.primary, rate.secondary].flatMap((value) => {
                  const w = readRecord(value)
                  if (typeof w.usedPercent !== 'number') {
                    return []
                  }
                  return [
                    {
                      remaining: Math.max(0, Math.min(100, 100 - w.usedPercent)),
                      minutes:
                        typeof w.windowDurationMins === 'number' ? w.windowDurationMins : undefined,
                      reset: typeof w.resetsAt === 'number' ? w.resetsAt : undefined
                    }
                  ]
                })
                const plan = plans.get(String(rate.planType))
                finish({
                  ...account,
                  detail: plan ? `ChatGPT ${plan}` : account.detail,
                  remaining: windows[0]?.remaining,
                  minutes: windows[0]?.minutes,
                  limits: windows
                })
              },
              () => finish(account)
            )
          } else {
            finish(account)
          }
        })
      }
      if (usage) {
        rpc.request(
          'getAuthStatus',
          { includeToken: false, refreshToken: false },
          (auth) => {
            localLogin = auth.authMethod === 'chatgpt'
            inspect()
          },
          inspect
        )
      } else {
        inspect()
      }
    }
  )
  const initial = Promise.race([prompt.promise, done])
  return {
    login,
    done,
    cancel,
    status: () => (phase === 'starting' || phase === 'waiting' ? initial : done),
    prompted: () => !!loginId
  }
}

export class Account {
  private active?: ReturnType<typeof attempt>
  private lastFailure?: AccountState
  private closed = false
  constructor(private readonly home: string) {}

  get checking() {
    return !!this.active
  }
  get pending() {
    return this.active?.login === true
  }

  async run(action: AccountAction): Promise<AccountState> {
    if (this.closed) {
      return unavailable('主机正在关闭。')
    }
    if (this.active) {
      if (action === 'cancel' && this.active.login) {
        return this.active.cancel()
      }
      if (isLogin(action) && !this.active.login) {
        return unavailable('正在检查当前连接，请刷新后继续。')
      }
      return this.active.status()
    }
    const previous = this.lastFailure
    this.lastFailure = undefined
    if (previous && action === 'status') {
      return previous
    }
    try {
      const request = attempt(this.home, action)
      this.active = request
      void request.done.then((state) => {
        if (request.prompted() && state.status === 'unavailable') {
          this.lastFailure = state
        }
        this.active = undefined
      })
      return await request.status()
    } catch {
      return readFailure
    }
  }

  async close() {
    this.closed = true
    await this.active?.cancel()
  }
}

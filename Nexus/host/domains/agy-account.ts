import { spawnProcess } from '../../core/packages/process-host/src/run-process'
import { createInterface } from 'node:readline'
import { agyLoginAnswer, agyLoginLink } from '../../core/main/antigravity/antigravity-sign-in-url'
import {
  parseAntigravityUsageEnvelope,
  parseAntigravityUsageStdout
} from '../../core/main/rate-limits/providers/antigravity/antigravity-usage-response'
import { agySpec, agyCommand } from '../adapters/orca/agy-process'
import { agySession } from '../adapters/orca/agy'
import type { AccountAction, AccountState } from '../../protocol/account'

const signedOut: AccountState = { status: 'signedOut', label: 'Antigravity' }
const failed: AccountState = {
  status: 'unavailable',
  label: 'Antigravity',
  detail: '无法连接 Antigravity，请检查 agy 安装、代理及账户授权。'
}
export class AgyAccount {
  private flow?: {
    status: Promise<AccountState>
    cancel: () => void
    answer: (value: string) => Promise<AccountState>
  }
  private catalogAt = 0
  private last?: AccountState
  private checking?: Promise<AccountState>
  constructor(
    private home: string,
    private key: () => string | undefined,
    private catalog: (ids: string[]) => void
  ) {}
  get pending() {
    return !!this.flow
  }
  async close() {
    this.flow?.cancel()
  }
  private async inspect(usage: boolean): Promise<AccountState> {
    const key = this.key()
    if (key) {
      if (Date.now() - this.catalogAt > 3600000) {
        const ids = await agySession(this.home, key)
        if (ids.length) {
          this.catalog(ids)
          this.catalogAt = Date.now()
        }
      }
      return { status: 'external', label: 'Antigravity', detail: 'Gemini API Key' }
    }
    const status = await agyCommand(this.home, ['login', '--status'])
    if (status.code !== 0) {
      return status.code === 1 ? signedOut : failed
    }
    const label = status.stdout.match(/[\w.+-]+@[\w.-]+\.[a-z]+/i)?.[0] ?? 'Antigravity'
    if (!usage) {
      return { status: 'signedIn', label, detail: 'Google' }
    }
    const [models, quota] = await Promise.all([
      agyCommand(this.home, ['models']),
      agyCommand(this.home, ['usage', '--json'])
    ])
    if (models.code === 0) {
      this.catalog(
        models.stdout
          .split(/\r?\n/)
          .flatMap((l) => (l.includes('\t') ? [l.split('\t')[0].trim()] : []))
      )
    }
    let reading = parseAntigravityUsageStdout(quota.stdout)
    if (!reading && quota.code === 0) {
      try {
        const data: unknown = JSON.parse(quota.stdout)
        reading = parseAntigravityUsageEnvelope({
          status: 'SUCCESS',
          command: { name: 'usage', data }
        })
      } catch {
        reading = null
      }
    }
    const limits = [reading?.session, reading?.weekly].flatMap((w) =>
      w
        ? [
            {
              remaining: 100 - w.usedPercent,
              minutes: w.windowMinutes,
              reset: w.resetsAt ? Math.floor(w.resetsAt / 1000) : undefined
            }
          ]
        : []
    )
    return {
      status: 'signedIn',
      label,
      detail: 'Google · Antigravity',
      remaining: limits[0]?.remaining,
      minutes: limits[0]?.minutes,
      limits
    }
  }
  async run(action: AccountAction, answer?: string): Promise<AccountState> {
    if (action === 'cancel') {
      this.flow?.cancel()
      return signedOut
    }
    if (this.flow) {
      return answer ? this.flow.answer(answer) : this.flow.status
    }
    if (answer) {
      throw new Error('授权已过期，请重新登录')
    }
    if (action === 'status' && this.last) {
      return this.last
    }
    if (action !== 'login' || this.key()) {
      this.checking ??= this.inspect(action !== 'status')
        .catch(() => failed)
        .finally(() => {
          this.checking = undefined
        })
      return this.checking
    }
    this.last = undefined
    const child = spawnProcess({ ...agySpec(this.home), args: ['acp', '--login'], stdio: 'pipe' })
    const start = Promise.withResolvers<AccountState>()
    const done = Promise.withResolvers<AccountState>()
    let url = ''
    let sent = false
    let ended = false
    const finish = (state: AccountState) => {
      if (ended) {
        return
      }
      ended = true
      clearTimeout(timer)
      this.flow = undefined
      this.last = state
      start.resolve(state)
      done.resolve(state)
    }
    const cancel = () => {
      finish(signedOut)
      child.kill()
    }
    const timer = setTimeout(cancel, 300000)
    this.flow = {
      status: start.promise,
      cancel,
      answer: (raw) => {
        const value = agyLoginAnswer(raw)
        if (!url || !value || sent) {
          throw new Error('授权码无效或已提交')
        }
        if (
          URL.canParse(value) &&
          new URL(value).searchParams.get('state') !== new URL(url).searchParams.get('state')
        ) {
          throw new Error('授权请求不匹配')
        }
        sent = true
        child.stdin.end(`${value}\n`)
        return done.promise
      }
    }
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on('line', (line) => {
        const link = agyLoginLink(line)
        if (link && !url) {
          url = link
          start.resolve({ status: 'pending', label: 'Antigravity', url, userCode: '' })
        }
      })
      stream.on('error', () => finish(failed))
    }
    child.stdin.on('error', () => finish(failed))
    child.once('error', () => finish(failed))
    child.once('close', (code) => {
      if (code === 0 && sent) {
        void this.inspect(false).then(finish, () => finish(failed))
      } else {
        finish(failed)
      }
    })
    return start.promise
  }
}

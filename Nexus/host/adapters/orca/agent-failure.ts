import { readRecord } from '../../../core/main/codex/app-server/codex-item-field-readers'

const advice = new Map([
  ['contextWindowExceeded', '上下文已满，请压缩上下文或缩短当前请求'],
  ['sessionBudgetExceeded', '当前会话已达到预算上限，请检查使用限制'],
  ['usageLimitExceeded', '账户额度已用完，请等待重置或切换账户'],
  ['rateLimitExceeded', '请求过于频繁，请稍后再试'],
  ['modelNotFound', '当前账户无法使用所选模型，请切换模型'],
  ['unauthorized', '身份验证失败，请检查账户授权'],
  ['sandboxError', '沙箱未能执行操作，请核对权限和工作目录'],
  ['serverOverloaded', '模型服务繁忙，请稍后再试'],
  ['internalServerError', '模型服务出现错误，请稍后再试'],
  ['authentication_failed', '身份验证失败，请检查账户授权'],
  ['billing_error', '账户计费异常，请检查额度或切换账户'],
  ['rate_limit', '请求达到限制，请检查额度或稍后再试'],
  ['error_max_turns', '已达到执行轮次上限，请检查结果后继续'],
  ['error_max_budget_usd', '已达到本轮预算上限，请核对使用限制']
])

export function agentFailure(raw: unknown) {
  const error = readRecord(raw)
  const kind = error.codexErrorInfo ?? error.type ?? error.code ?? raw
  if (typeof kind === 'string') {
    if (kind.endsWith('SpendLimitExceeded')) {
      return '已达到消费上限，请检查账户与项目预算'
    }
    if (advice.has(kind)) {
      return advice.get(kind)
    }
  }
  const info = readRecord(kind)
  const transport =
    info.httpConnectionFailed ??
    info.responseStreamConnectionFailed ??
    info.responseStreamDisconnected ??
    info.responseTooManyFailedAttempts
  const status = readRecord(transport).httpStatusCode ?? error.status ?? error.code
  if (status === 401) {
    return '身份验证失败，请检查账户授权'
  }
  if (status === 403) {
    return '服务拒绝访问，请检查账户与模型权限'
  }
  if (status === 429) {
    return '请求达到限制，请检查额度或稍后再试'
  }
  if (status === 503 || status === 502) {
    return '模型服务暂不可用，请稍后再试'
  }
  if (transport) {
    return '与模型服务的连接中断，请检查网络并核对本轮结果'
  }
  return undefined
}

import type { Session } from '../../protocol'
export const busy = (s: Session) => ['running', 'approval', 'stopping'].includes(s.status)
export const explain = (error: unknown) =>
  error instanceof Error
    ? error.message.replace(/^Error invoking remote method .*?: Error: /, '')
    : '主机未响应'

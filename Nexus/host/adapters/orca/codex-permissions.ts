import { codexStructuredPermissionPolicy } from '../../../core/shared/agent-launch/permissions/codex-permission-policy'

export function codexPermissions(input: {
  chat: boolean
  nativeProject?: boolean
  tool?: unknown
  readOnly?: boolean
  fullAccess?: boolean
}) {
  const full =
    !!input.fullAccess && (!!input.nativeProject || !!input.tool) && !input.chat && !input.readOnly
  const { sandbox, ...approval } = full
    ? codexStructuredPermissionPolicy('full-access')
    : { sandbox: 'read-only', approvalPolicy: 'untrusted', approvalsReviewer: 'user' }
  const sandboxPolicy = full
    ? { type: 'dangerFullAccess' }
    : { type: 'readOnly', networkAccess: false }
  return {
    full,
    label: input.chat
      ? '仅聊天'
      : input.readOnly
        ? '只读'
        : full
          ? '完全访问'
          : input.tool
            ? '编辑需确认'
            : '只读 · 按需审批',
    thread: { sandbox, ...approval },
    turn: { sandboxPolicy, ...approval },
    verify(result: Record<string, unknown>, actual: Record<string, unknown>) {
      if (
        actual.type !== sandboxPolicy.type ||
        result.approvalPolicy !== approval.approvalPolicy ||
        (!full && (actual.networkAccess !== false || result.approvalsReviewer !== 'user'))
      ) {
        throw new Error('Codex 返回的沙箱或审批策略与所选权限不符，已取消发送')
      }
    }
  }
}

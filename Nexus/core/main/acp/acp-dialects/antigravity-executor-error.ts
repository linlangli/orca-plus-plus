// agy formats Google RPC / HTTP / executor failures as standalone "<warning sign> ..." chunks
// before closing the prompt with end_turn. Reject blank-line paragraph breaks so assistant prose
// starting with a quoted warning is never misclassified as a provider failure.
const BLANK_LINE = /\r?\n[ \t]*\r?\n/
const GOOGLE_RPC_STATUS_ERROR =
  /^\u26a0 (?:CANCELLED|UNKNOWN|INVALID_ARGUMENT|DEADLINE_EXCEEDED|NOT_FOUND|ALREADY_EXISTS|PERMISSION_DENIED|RESOURCE_EXHAUSTED|FAILED_PRECONDITION|ABORTED|OUT_OF_RANGE|UNIMPLEMENTED|INTERNAL|UNAVAILABLE|DATA_LOSS|UNAUTHENTICATED) \(code (?:[45]\d{2}|[1-9]|1[0-6])\)(?::(?: |$|\r?\n)|$)/
const EXECUTOR_OR_REQUEST_ERROR =
  /^\u26a0 (?:(?:agent executor error|failed to construct executor|request failed \(code [45]\d{2}\)|request failed with status [45]\d{2}):(?: |$|\r?\n)|request failed with empty body \(code [45]\d{2}\)$)/

export function isAntigravityProviderFailureNotice(text: string): boolean {
  const notice = text.trim()
  if (!notice.startsWith('\u26a0 ') || BLANK_LINE.test(notice)) {
    return false
  }
  return GOOGLE_RPC_STATUS_ERROR.test(notice) || EXECUTOR_OR_REQUEST_ERROR.test(notice)
}

export type WebSocketSourceGuard = {
  admit(remoteAddress: string | undefined): boolean
}

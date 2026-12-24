export const MAX_LOCAL_RUNTIME_RPC_MESSAGE_BYTES = 1024 * 1024

// Agent waits keep their own bounded pool so waiting on chats cannot starve terminal/ask/browser-host polls.
export const AGENT_WAIT_LONG_POLL_CAP = 16

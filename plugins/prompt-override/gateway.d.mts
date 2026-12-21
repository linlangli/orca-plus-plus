import type { IncomingMessage, ServerResponse } from 'node:http'

type PromptState = {
  options: {
    enabled: boolean
    mode: string
    system_prompt: string
    replace_reminders: string
    strip_tags: string[]
    debug: boolean
  }
  log(message: string): void
  count(agent: string, changed: boolean): void
}

export function processPrompt(
  raw: Buffer,
  protocol: 'chat' | 'responses',
  agent: string,
  state?: PromptState
): Buffer
export function forwardResponses(
  req: IncomingMessage,
  res: ServerResponse,
  baseUrl: string,
  key: string,
  state?: PromptState
): Promise<void>

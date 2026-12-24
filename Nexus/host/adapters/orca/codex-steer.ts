import type { startCodexServer } from './codex-stdio'

export type Steer = (id: string, text: string, accepted: () => void) => Promise<void>

export function createSteer(
  rpc: ReturnType<typeof startCodexServer>,
  threadId: string | undefined,
  turnId: string,
  ready: () => boolean
): Steer {
  return async (clientUserMessageId, text, accepted) => {
    if (!threadId || !ready()) {
      throw new Error('当前轮次不可补充，请先排队')
    }
    await new Promise<void>((resolve, reject) => {
      rpc.request(
        'turn/steer',
        {
          threadId,
          expectedTurnId: turnId,
          clientUserMessageId,
          input: [{ type: 'text', text, text_elements: [] }]
        },
        (reply) => {
          if (reply.turnId !== turnId) {
            return reject(new Error('无法核对补充回执，请检查本轮记录'))
          }
          try {
            accepted()
            resolve()
          } catch (error) {
            reject(error)
          }
        },
        reject
      )
    })
  }
}

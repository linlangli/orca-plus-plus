import { z } from 'zod'
import { imageInputs } from './images'
import { citations } from './citations'

const id = z.uuid()
const version = z.number().int().nonnegative()
export const messageText = z.string().trim().min(1).max(24000)
export const maxQueue = 8
export const revokedHold = 'revoked'
export const editHold = 'editing'
export const queuedMessage = z.strictObject({
  id,
  prompt: messageText,
  citations,
  target: z
    .object({
      account: z.string(),
      model: z.string().optional(),
      agent: z.string(),
      different: z.boolean()
    })
    .optional(),
  imageCount: z.number().int().min(1).max(4).optional()
})
export type QueuedMessage = z.infer<typeof queuedMessage>
export const queueView = z.strictObject({
  version,
  paused: z.string().nullable(),
  items: z.array(queuedMessage).max(maxQueue)
})
export type QueueView = z.infer<typeof queueView>
const send = { id, runId: id, prompt: messageText, citations }
export const delivery = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('enqueue'), ...send, version, images: imageInputs.optional() }),
  z.strictObject({ kind: z.literal('steer'), ...send }),
  z.strictObject({ kind: z.literal('promote'), version, id, runId: id }),
  z.strictObject({ kind: z.literal('remove'), version, id }),
  z.strictObject({
    kind: z.literal('move'),
    version,
    id,
    to: z
      .number()
      .int()
      .min(0)
      .max(maxQueue - 1)
  }),
  z.strictObject({ kind: z.literal('clear'), version }),
  z.strictObject({ kind: z.literal('pause'), version }),
  z.strictObject({ kind: z.literal('resume'), version }),
  z.strictObject({
    kind: z.literal('update'),
    version,
    id,
    prompt: messageText,
    resume: z.boolean(),
    detach: z.boolean()
  })
])
export type Delivery = z.infer<typeof delivery>

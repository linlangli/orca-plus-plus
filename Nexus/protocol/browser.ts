import { z } from 'zod'
import { safePage } from './preview'
import { sanitize } from './turn-recovery'

const text = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine((value) => !/[\p{Cc}\p{Cf}]/u.test(value) && sanitize(value) === value)
export const pageAddress = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (value) =>
      /^https?:\/\//i.test(value) &&
      !/[\s\p{Cc}\p{Cf}\\]/u.test(value) &&
      safePage(value) &&
      sanitize(value) === value
  )
  .transform((value) => new URL(value).href)
  .pipe(z.string().max(2048))

const fields = z.strictObject({
  action: z.enum(['open', 'external', 'read', 'click', 'fill', 'reload']),
  url: z.string().max(2048),
  target: z.string().max(300).optional(),
  value: z.string().max(300).optional()
})
export const browserSchema = z.toJSONSchema(fields, { target: 'draft-7' })
export const browserAction = fields
  .extend({
    url: pageAddress,
    target: text.optional(),
    value: text.optional()
  })
  .refine(
    ({ action, target, value }) =>
      (action === 'click' || action === 'fill') === !!target && (action === 'fill') === !!value
  )

export type BrowserAction = z.infer<typeof browserAction>
export const browserTask = z.strictObject({
  id: z.uuid(),
  sessionId: z.uuid(),
  action: browserAction
})
export const browserResult = z.strictObject({ success: z.boolean(), text: z.string().max(8192) })
export const browserJob = z.strictObject({
  method: z.literal('browserJob'),
  id: z.uuid(),
  result: browserResult.optional()
})
export type BrowserResult = z.infer<typeof browserResult>
export const agentPartition = (id: string) => `nexus-page-${id}`
export const browserName = 'nexus_browser'

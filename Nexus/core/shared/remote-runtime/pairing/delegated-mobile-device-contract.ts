import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
export const DELEGATED_PHONE_NAME_MAX_CHARS = 128

const DelegatedPhoneSchema = lazyZodSchema(() =>
  z
    .object({
      phoneKey: z.string().min(1).max(128),
      name: z.string().min(1).max(DELEGATED_PHONE_NAME_MAX_CHARS)
    })
    .strict()
)

export type DelegatedPhone = z.infer<typeof DelegatedPhoneSchema>

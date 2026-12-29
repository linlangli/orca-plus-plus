import { z } from 'zod'
export const imageInputs = z
  .array(
    z
      .string()
      .max(720000)
      .regex(/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/)
  )
  .max(4)
  .refine((a) => a.join('').length <= 760000)

export const replyImageRequest = z.strictObject({
  method: z.literal('replyImage'),
  workspaceId: z.uuid(),
  path: z.string().min(1).max(4096)
})
export const replyImageResult = z
  .string()
  .max(7_000_000)
  .regex(/^data:image\/(png|jpeg|webp|gif);base64,[a-zA-Z0-9+/]+={0,2}$/)

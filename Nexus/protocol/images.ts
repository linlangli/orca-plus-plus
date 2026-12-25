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

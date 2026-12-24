import { z } from 'zod'

const task = z.strictObject({
  sessionId: z.uuid(),
  runId: z.uuid(),
  title: z.string(),
  scope: z.string(),
  status: z.enum([
    'approval',
    'running',
    'stopping',
    'failed',
    'interrupted',
    'idle',
    'stopped',
    'paused'
  ])
})
export const attentionSchema = z.strictObject({
  hostId: z.uuid(),
  hostName: z.string(),
  items: z.array(task)
})
export type Attention = z.infer<typeof attentionSchema>
export type Task = z.infer<typeof task>

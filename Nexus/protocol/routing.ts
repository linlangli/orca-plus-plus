import { z } from 'zod'
export const effortLabels = {
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  max: '最大',
  ultra: '超高'
}
export const effort = z.enum(['low', 'medium', 'high', 'xhigh', 'max', 'ultra'])
import { modelId as model, profileId as profile, provider } from './profiles'
export const selection = z.strictObject({
  profile,
  readOnly: z.boolean().optional(),
  fullAccess: z.boolean().optional(),
  model: model.optional(),
  effort: effort.optional()
})
export type Selection = z.infer<typeof selection>
export const routeRequest = z.strictObject({
  sessionId: z.uuid(),
  choice: selection.optional(),
  providers: z.boolean().optional()
})
export const routeState = z.strictObject({
  current: selection,
  profiles: z.array(
    z.strictObject({
      id: profile,
      provider,
      name: z.string().max(80),
      models: z.array(z.object({ id: model, levels: z.array(effort) }))
    })
  )
})
export type RouteState = z.infer<typeof routeState>

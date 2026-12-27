import { citations } from './citations'
import { imageInputs } from './images'
import { z } from 'zod'
export const effortLabels = {
  none: '关闭',
  minimal: '最低',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  max: '最大',
  ultra: '超高'
}
export const effort = z.enum(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'])
import { relayAgent, modelId as model, profileId as profile, provider } from './profiles'
export const selection = z.strictObject({
  profile,
  agent: relayAgent.optional(),
  readOnly: z.boolean().optional(),
  chatEdit: z.boolean().optional(),
  fullAccess: z.boolean().optional(),
  model: model.optional(),
  effort: effort.optional()
})
export type Selection = z.infer<typeof selection>
export function chatPermission(choice: Selection) {
  return !choice.chatEdit || choice.readOnly
    ? '仅聊天'
    : choice.fullAccess
      ? '完全访问'
      : '编辑需确认'
}
export const contextReport = z.strictObject({
  usedTokens: z.number().positive(),
  windowTokens: z.number().positive().optional()
})
export type ContextReport = z.infer<typeof contextReport>
const threadState = z.strictObject({
  canEdit: z.boolean(),
  usage: contextReport.optional()
})
export const remoteRoute = z.strictObject({
  account: z.string(),
  thread: threadState.optional(),
  model: z.string(),
  agent: z.string(),
  permission: z.string(),
  level: z.string().optional(),
  unavailable: z.boolean()
})
export const routeRequest = z.strictObject({
  sessionId: z.uuid(),
  choice: selection.optional(),
  providers: z.boolean().optional(),
  discover: profile.optional(),
  setDefault: z.boolean().optional(),
  attachmentsFor: z.uuid().optional(),
  roleFrom: z.uuid().optional(),
  carry: z.string().min(1).max(24000).optional()
})
export type RouteRequest = z.infer<typeof routeRequest>
export const routeState = z.strictObject({
  current: selection,
  thread: threadState.optional(),
  images: imageInputs.optional(),
  references: citations.optional(),
  preferred: selection.optional(),
  inherited: z.string().optional(),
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

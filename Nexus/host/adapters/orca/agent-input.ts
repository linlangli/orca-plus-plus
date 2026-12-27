import type { ProjectTool } from '../../domains/project-tools'
import type { Steer } from './codex-steer'
export type AgentInput = {
  key?: string
  endpoint?: string
  images?: string[]
  cwd: string
  home: string
  model?: string
  effort?: string
  prompt: string
  chat: boolean
  chatEdit?: boolean
  fullAccess?: boolean
  readOnly?: boolean
  extension?: ProjectTool
  tool?: ProjectTool
  threadId?: string
  signal: AbortSignal
  onThread: (id: string) => void
  onReady: (steer: Steer) => void
  onEvent: (type: 'delta' | 'tool' | 'notice', text: string) => void
  approve: (summary: string) => Promise<boolean>
}

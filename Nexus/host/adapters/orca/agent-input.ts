import type { CommandPreviews } from './command-previews'
import type { Question } from '../../../protocol/questions'
import type { ContextReport } from '../../../protocol/routing'
import type { HistoryMessage } from '../../storage/thread-handoff'
import type { ProjectTool } from '../../domains/project-tools'
import type { Steer } from './codex-steer'
export type ToolCheckpoint = { step: number; phase: 'started' | 'completed' | 'output' }
export type AgentInput = {
  previews?: CommandPreviews
  key?: string
  endpoint?: string
  images?: string[]
  cwd: string
  home: string
  model?: string
  effort?: string
  prompt: string
  nativeProject?: boolean
  chat: boolean
  chatEdit?: boolean
  fullAccess?: boolean
  readOnly?: boolean
  browser?: ProjectTool
  extension?: ProjectTool
  tool?: ProjectTool
  threadId?: string
  history: HistoryMessage[]
  rebuild: () => HistoryMessage[]
  signal: AbortSignal
  markPending: () => void
  onSpend: (input: number, output: number, model?: string) => void
  onContext: (report: ContextReport) => void
  onThread: (id: string) => void
  onReady: (steer: Steer) => void
  onEvent: (type: 'delta' | 'tool' | 'notice', text: string, checkpoint?: ToolCheckpoint) => void
  askUser?: (questions: Question[]) => Promise<string[]>
  approve: (summary: string, step?: number) => Promise<boolean>
}

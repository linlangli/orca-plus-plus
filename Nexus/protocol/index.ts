import { z } from 'zod'
import { fileQuery, type FileQuery, type FileResult } from './files'
import { mergeInput, mergeSource, type MergeInput } from './merge'
import { accountAction, type AccountAction, type AccountState } from './account'
import { worktreeInput, worktreePlan, type WorktreeInput, type WorktreePlan } from './worktree'
import { reviewTarget, type ReviewTarget, type EditReview, type ReviewResult } from './edits'

export const version = 1
const id = z.uuid()
const text = z.string().trim().min(1).max(24000)
export const entity = z.enum(['project', 'workspace', 'session'])
export type Entity = z.infer<typeof entity>
const local = [
  z.strictObject({ method: z.literal('account'), action: accountAction }),
  z.strictObject({ method: z.literal('planWorktree'), input: worktreeInput }),
  z.strictObject({
    method: z.literal('createWorktree'),
    input: worktreeInput,
    expected: worktreePlan
  }),
  z.strictObject({ method: z.literal('review'), target: reviewTarget }),
  z.strictObject({
    method: z.literal('confirm'),
    target: reviewTarget,
    stamp: z.string().length(64)
  }),
  z.strictObject({
    method: z.literal('open'),
    path: z.string().min(1).max(4096),
    projectId: id.optional()
  }),
  z.strictObject({ method: z.literal('files'), workspaceId: id, query: fileQuery }),
  z.strictObject({ method: z.literal('shutdown') }),
  z.strictObject({ method: z.literal('offer') }),
  z.strictObject({ method: z.literal('devices') }),
  z.strictObject({ method: z.literal('approve'), deviceId: z.string().min(1).max(256) }),
  z.strictObject({ method: z.literal('revoke'), deviceId: z.string().min(1).max(256) })
] as const

const controls = [
  z.strictObject({
    method: z.literal('snapshot'),
    after: z.number().int().nonnegative().default(0),
    known: z.string().max(80).optional()
  }),
  z.strictObject({ method: z.literal('new'), workspaceId: id, operationId: id }),
  z.strictObject({ method: z.literal('chat'), operationId: id }),
  z.strictObject({ method: z.literal('merge'), operationId: id, input: mergeInput }),
  z.strictObject({
    method: z.literal('rename'),
    entity,
    id,
    title: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^\r\n]+$/)
  }),
  z.strictObject({ method: z.literal('send'), sessionId: id, prompt: text, operationId: id }),
  z.strictObject({ method: z.literal('stop'), runId: id }),
  z.strictObject({ method: z.literal('decide'), approvalId: id, allow: z.boolean() })
] as const
export const remoteCommands = z.discriminatedUnion('method', controls)
export const commands = z.discriminatedUnion('method', [...controls, ...local])
export type Command = z.input<typeof commands>
export const request = z.strictObject({
  version: z.literal(version),
  hostId: id,
  command: commands
})
export const response = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), result: z.unknown() }),
  z.strictObject({ ok: z.literal(false), error: z.string() })
])
export const eventTypes = [
  'user',
  'delta',
  'tool',
  'notice',
  'approval',
  'edit',
  'change',
  'decision',
  'error',
  'done'
] as const
export const snapshotSchema = z.object({
  revision: z.string().min(1).max(80),
  hostId: id,
  hostName: z.string(),
  projects: z.array(z.object({ id, name: z.string() })),
  workspaces: z.array(
    z.object({
      id,
      path: z.string(),
      name: z.string(),
      kind: z.enum(['folder', 'chat']),
      projectId: id.nullable()
    })
  ),
  hasMore: z.boolean(),
  sessions: z.array(
    z.object({
      id,
      workspaceId: id,
      sources: z.array(mergeSource),
      title: z.string(),
      status: z.enum([
        'idle',
        'running',
        'approval',
        'stopping',
        'failed',
        'interrupted',
        'stopped'
      ]),
      runId: id.nullable(),
      approvalId: id.nullable(),
      editApproval: z.boolean(),
      hasThread: z.boolean(),
      canEdit: z.boolean(),
      approvalText: z.string().nullable()
    })
  ),
  events: z.array(
    z.object({
      sequence: z.number().int().positive(),
      sessionId: id,
      runId: id,
      type: z.enum(eventTypes),
      text: z.string()
    })
  )
})
export type Snapshot = z.infer<typeof snapshotSchema>
export type Session = Snapshot['sessions'][number]
export type EventType = (typeof eventTypes)[number]
export type NexusBridge = {
  account(action: AccountAction): Promise<AccountState>
  openLogin(): Promise<void>
  planWorktree(input: WorktreeInput): Promise<WorktreePlan>
  createWorktree(input: WorktreeInput, expected: WorktreePlan): Promise<string>
  review(target: ReviewTarget): Promise<EditReview>
  confirm(target: ReviewTarget, stamp: string): Promise<ReviewResult>
  hosts(): Promise<string[]>
  selectHost(name: string): void
  snapshot(after?: number, hostId?: string, known?: string): Promise<Snapshot | null>
  chooseFolder(projectId?: string): Promise<string | null>
  newChat(): Promise<string>
  merge(input: MergeInput): Promise<string>
  rename(entity: Entity, id: string, title: string): Promise<void>
  files(workspaceId: string, query: FileQuery): Promise<FileResult>
  newSession(workspaceId: string): Promise<string>
  send(sessionId: string, prompt: string): Promise<void>
  stop(runId: string): Promise<void>
  decide(approvalId: string, allow: boolean): Promise<void>
}
declare global {
  var nexus: NexusBridge
}

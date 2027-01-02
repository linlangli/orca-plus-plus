import type { Identity, IdentityAction } from './identity'
import { tokenQuery, type TokenQuery, type TokenReport } from './token-report'
import { commandPreviews, eventTypes } from './event-types'
import { questions, decision, type Decision } from './questions'
import { networkControl, type NetworkControl, type AccessState, type Computer } from './tailnet'
import type { TerminalOutput, TerminalRequest } from './terminal'
import { botAction, type BotAction, type BotSettings } from './bots'
import type { Pairing, PeerAction, PeerEntry } from './peers'
import { z } from 'zod'
import { citations, type Citation } from './citations'
import { delivery, messageText, queueView, type Delivery } from './delivery'
import type { Attention } from './attention'
import { fileQuery, type FileQuery, type FileResult } from './files'
import { mergeInput, mergeSource, type MergeInput } from './merge'
import { accountAction, type AccountAction, type AccountState } from './account'
import { worktreeInput, worktreePlan, type WorktreeInput, type WorktreePlan } from './worktree'
import { reviewTarget, type ReviewTarget, type EditReview, type ReviewResult } from './edits'

import { imageInputs, replyImageRequest } from './images'
export { imageInputs }
export const version = 1
const id = z.uuid()
export const entity = z.enum(['project', 'workspace', 'session'])
export type Entity = z.infer<typeof entity>
import { remoteRoute, routeRequest, type RouteState, type Selection } from './routing'
import * as profiles from './profiles'
export const impact = z.array(z.object({ title: z.string(), queued: z.number() }))
import { libraryAction, appearance, type LibraryAction } from './library'
import * as project from './project'
import { workAction, type WorkAction, type WorkResult } from './workbench'
import { integrationAction, type IntegrationAction, type IntegrationView } from './integrations'
import type { RadarResult } from './reset-radar'
import { browserJob } from './browser'
const local = [
  browserJob,
  z.strictObject({ method: z.literal('resetRadar'), force: z.boolean() }),
  z.strictObject({ method: z.literal('integrations'), action: integrationAction }),
  z.strictObject({ method: z.literal('network'), action: networkControl }),
  z.strictObject({ method: z.literal('work'), workspaceId: id, action: workAction }),
  z.strictObject({ method: z.literal('organize'), id, action: libraryAction }),
  z.strictObject({ method: z.literal('project'), workspaceId: id, action: project.projectAction }),
  z.strictObject({ method: z.literal('bot'), action: botAction }),
  z.strictObject({ method: z.literal('impact'), profile: profiles.profileId }),
  z.strictObject({ method: z.literal('probeProvider'), input: profiles.providerProbe }),
  z.strictObject({ method: z.literal('tokenHistory'), query: tokenQuery }),
  z.strictObject({ method: z.literal('accountOverview') }),
  z.strictObject({ method: z.literal('importOrca'), renew: profiles.profileId.optional() }),
  z.strictObject({ method: z.literal('profiles'), action: profiles.profileAction }),
  z.strictObject({ method: z.literal('routing'), input: routeRequest }),
  z.strictObject({
    method: z.literal('account'),
    action: accountAction,
    answer: z.string().max(16384).optional(),
    profile: profiles.profileId.optional()
  }),
  z.strictObject({ method: z.literal('planWorktree'), input: worktreeInput }),
  z.strictObject({ method: z.literal('archive'), workspaceId: id, archived: z.boolean() }),
  z.strictObject({
    method: z.literal('createWorktree'),
    input: worktreeInput,
    expected: worktreePlan
  }),
  z.strictObject({
    method: z.literal('open'),
    path: z.string().min(1).max(4096),
    projectId: id.optional()
  }),

  z.strictObject({ method: z.literal('shutdown') }),
  z.strictObject({ method: z.literal('offer') }),
  z.strictObject({ method: z.literal('devices') }),
  z.strictObject({ method: z.literal('approve'), deviceId: z.string().min(1).max(256) }),
  z.strictObject({ method: z.literal('revoke'), deviceId: z.string().min(1).max(256) })
] as const

const controls = [
  replyImageRequest,
  z.strictObject({ method: z.literal('files'), workspaceId: id, query: fileQuery }),
  z.strictObject({ method: z.literal('review'), target: reviewTarget }),
  z.strictObject({
    method: z.literal('confirm'),
    target: reviewTarget,
    stamp: z.string().length(64)
  }),
  z.strictObject({
    method: z.literal('snapshot'),
    after: z.number().int().nonnegative().default(0),
    known: z.string().max(80).optional()
  }),
  z.strictObject({ method: z.literal('new'), workspaceId: id, operationId: id }),
  z.strictObject({ method: z.literal('chat'), operationId: id }),
  z.strictObject({ method: z.literal('deleteChat'), sessionId: id, runId: id.nullable() }),
  z.strictObject({ method: z.literal('branchHistory'), sessionId: id }),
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
  z.strictObject({
    method: z.literal('send'),
    sessionId: id,
    prompt: messageText,
    operationId: id,
    images: imageInputs.optional(),
    citations: citations.optional()
  }),
  z.strictObject({ method: z.literal('deliver'), sessionId: id, action: delivery }),
  z.strictObject({ method: z.literal('attention') }),
  z.strictObject({ method: z.literal('stop'), runId: id }),
  z.strictObject({ method: z.literal('decide'), approvalId: id, allow: decision })
] as const
export const remoteCommands = z.discriminatedUnion('method', controls).refine((c) => {
  if (c.method === 'review' || c.method === 'confirm') {
    return !!c.target.approvalId
  }
  if (c.method === 'deliver' && 'citations' in c.action) {
    return !c.action.citations.length && !(c.action.kind === 'enqueue' && c.action.images?.length)
  }
  return c.method !== 'send' || (!c.citations?.length && !c.images?.length)
})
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
export { eventTypes }
export const snapshotSchema = z.object({
  revision: z.string().min(1).max(80),
  eventCursor: z.number().int().nonnegative(),
  hostId: id,
  hostName: z.string(),
  projects: z.array(
    z.object({
      id,
      name: z.string(),
      sharedFiles: z.boolean().optional(),
      style: appearance.optional()
    })
  ),
  removedProjects: z.array(z.object({ id, name: z.string() })).optional(),
  archivedSessions: z.array(z.object({ id, title: z.string(), workspaceId: id })).optional(),
  archived: z.array(
    z.object({
      id,
      projectId: id,
      path: z.string(),
      name: z.string(),
      count: z.number().int().nonnegative()
    })
  ),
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
      remote: remoteRoute.optional(),
      hasCarry: z.boolean().optional(),
      roleName: z.string().max(80).optional(),
      botDisabled: z.boolean().optional(),
      botAvatar: z.string().max(16).optional(),
      browserJob: z.strictObject({ id, external: z.boolean() }).optional(),
      canSteer: z.boolean().optional(),
      previews: commandPreviews,
      questions: questions.optional(),
      nextRoute: z.boolean().optional(),
      canEdit: z.boolean(),
      queue: queueView,
      approvalText: z.string().nullable()
    })
  ),
  events: z.array(
    z.object({
      sequence: z.number().int().positive(),
      sessionId: id,
      runId: id,
      type: z.enum(eventTypes),
      toolStep: z.number().int().positive().nullish(),
      toolPhase: z.enum(['started', 'completed', 'output']).nullish(),
      text: z.string()
    })
  )
})
export type Snapshot = z.infer<typeof snapshotSchema>
export type Session = Snapshot['sessions'][number]
export type EventType = (typeof eventTypes)[number]
export type NexusBridge = {
  identity(action: IdentityAction): Promise<Identity | null>
  runBrowser(id: string, guest?: number): Promise<void>
  integrations(action: IntegrationAction): Promise<IntegrationView>
  terminal(id: string, request: TerminalRequest): Promise<void>
  onTerminal(handler: (event: TerminalOutput) => void): () => void
  routing(
    sessionId: string,
    choice?: Selection,
    options?: {
      discover?: string
      setDefault?: boolean
      carry?: string
      attachmentsFor?: string
      roleFrom?: string
    }
  ): Promise<RouteState>
  impact(profile: string): Promise<z.infer<typeof impact>>
  probeProvider(input: profiles.ProviderProbe): Promise<string[]>
  proxy(action: profiles.ProxyAction): Promise<string>
  resetRadar(force?: boolean): Promise<RadarResult>
  openReplyLink(url: string): Promise<void>
  openRadarLink(url: string): Promise<void>
  tokenHistory(query: TokenQuery): Promise<TokenReport>
  accountOverview(): Promise<profiles.AccountOverview>
  importOrca(renew?: string): Promise<z.infer<typeof profiles.importSummary>>
  profiles(action: profiles.ProfileAction): Promise<profiles.ProfileInfo[]>
  account(action: AccountAction, profile?: string, answer?: string): Promise<AccountState>
  openLogin(profile?: string): Promise<void>
  planWorktree(input: WorktreeInput): Promise<WorktreePlan>
  archive(workspaceId: string, archived: boolean): Promise<string | null>
  createWorktree(input: WorktreeInput, expected: WorktreePlan): Promise<string>
  review(target: ReviewTarget): Promise<EditReview>
  confirm(target: ReviewTarget, stamp: string): Promise<ReviewResult>
  hosts(): Promise<PeerEntry[]>
  network(action: NetworkControl): Promise<AccessState>
  copyPairingLink(): Promise<string>
  setupServe(): Promise<void>
  computer(alias: string): Promise<Computer | null>
  managePeer(action: PeerAction): Promise<Pairing | null>
  attention(alias: string): Promise<Attention>
  selectHost(name: string): void
  previewHost(name: string, ...args: Parameters<NexusBridge['snapshot']>): Promise<Snapshot | null>
  snapshot(after?: number, hostId?: string, known?: string): Promise<Snapshot | null>
  work(id: string, action: WorkAction): Promise<WorkResult>
  organize(id: string, action: LibraryAction): Promise<void>
  selectDirectory(): Promise<string | null>
  chooseFolder(projectId?: string): Promise<string | null>
  deleteChat(sessionId: string, runId: string | null): Promise<void>
  project(
    id: string,
    action: project.ProjectAction
  ): Promise<{
    history?: project.MemoryEntry[]
    settings: project.ProjectSettings
    sessionId?: string
  }>
  bot(action: BotAction): Promise<{ id: string; settings?: BotSettings }>
  newChat(bot?: 'codex'): Promise<string>
  branchHistory(id: string): Promise<string>
  merge(input: MergeInput): Promise<string>
  rename(entity: Entity, id: string, title: string): Promise<void>
  replyImage(workspaceId: string, path: string): Promise<string>
  files(workspaceId: string, query: FileQuery): Promise<FileResult>
  newSession(workspaceId: string): Promise<string>
  send(
    sessionId: string,
    prompt: string,
    citations?: Citation[],
    operationId?: string,
    images?: string[]
  ): Promise<void>
  deliver(sessionId: string, action: Delivery): Promise<number>
  stop(runId: string): Promise<void>
  decide(approvalId: string, allow: Decision): Promise<void>
}

import { z } from 'zod'

export const version = 1
const id = z.uuid()
const text = z.string().trim().min(1).max(24000)
const local = [
  z.strictObject({ method: z.literal('open'), path: z.string().min(1).max(4096) }),
  z.strictObject({ method: z.literal('shutdown') }),
  z.strictObject({ method: z.literal('offer') }),
  z.strictObject({ method: z.literal('devices') }),
  z.strictObject({ method: z.literal('approve'), deviceId: z.string().min(1).max(256) }),
  z.strictObject({ method: z.literal('revoke'), deviceId: z.string().min(1).max(256) })
] as const

const controls = [
  z.strictObject({
    method: z.literal('snapshot'),
    after: z.number().int().nonnegative().default(0)
  }),
  z.strictObject({ method: z.literal('new'), workspaceId: id, operationId: id }),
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
  'decision',
  'error',
  'done'
] as const
export const snapshotSchema = z.object({
  hostId: id,
  hostName: z.string(),
  workspaces: z.array(z.object({ id, path: z.string(), name: z.string() })),
  sessions: z.array(
    z.object({
      id,
      workspaceId: id,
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
  hosts(): Promise<string[]>
  selectHost(name: string): void
  snapshot(): Promise<Snapshot>
  chooseFolder(): Promise<string | null>
  newSession(workspaceId: string): Promise<string>
  send(sessionId: string, prompt: string): Promise<void>
  stop(runId: string): Promise<void>
  decide(approvalId: string, allow: boolean): Promise<void>
}
declare global {
  var nexus: NexusBridge
}

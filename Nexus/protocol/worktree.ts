import { z } from 'zod'

const kind = z.literal('git')
const branch = z.string().min(1).max(160)
const path = z.string().min(1).max(4096)

export const worktreeInput = z.strictObject({
  projectId: z.uuid(),
  kind,
  name: z.string().min(1).max(80),
  branch
})
export type WorktreeInput = z.infer<typeof worktreeInput>

export const worktreePlan = z.strictObject({
  projectId: z.uuid(),
  kind,
  root: path,
  path,
  branch,
  head: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
  identity: z.string().min(1).max(512)
})
export type WorktreePlan = z.infer<typeof worktreePlan>

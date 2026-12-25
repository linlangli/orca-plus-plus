import { codexBotId } from '../../protocol/bots'
import { normalizeRuntimePathSeparators } from '../../../src/shared/file-access/cross-platform-path'
import { parseQuickOpenQueryTarget } from '../../../src/shared/quick-open/quick-open-query-target'
import type { Session, Snapshot } from '../../protocol'

type Message = Snapshot['events'][number]
export type SearchHit = {
  key: string
  label: string
  detail: string
  sessionId: string
  sequence?: number
}

export function searchFileTarget(query: string) {
  const { pathQuery, ...position } = parseQuickOpenQueryTarget(query)
  const path = normalizeRuntimePathSeparators(pathQuery).replace(/^\.\//, '')
  if (
    !path ||
    path.startsWith('/') ||
    path.startsWith('~/') ||
    /[:\p{Cc}]/u.test(path) ||
    path.split('/').some((part) => part === '..' || part === '.')
  ) {
    return
  }
  const direct =
    !!position.line || /^\.[/\\]/.test(pathQuery) || path.includes('/') || /\.[^ .]+$/.test(path)
  return { path, direct: direct && !path.endsWith('/'), position }
}

export function mergeSessionDeltas(events: readonly Message[]) {
  const messages: Message[] = []
  const streams = new Map<string, Message>()
  for (const event of events) {
    if (event.type !== 'delta') {
      streams.delete(event.sessionId)
      messages.push(event)
      continue
    }
    const previous = streams.get(event.sessionId)
    if (previous?.runId === event.runId) {
      previous.text += event.text
    } else {
      const message = { ...event }
      messages.push(message)
      streams.set(event.sessionId, message)
    }
  }
  return messages
}

export function searchSnapshot(
  snapshot: Snapshot,
  messages: Message[],
  query: string,
  current?: Session
) {
  const projects: SearchHit[] = []
  const workspaces: SearchHit[] = []
  const sessions: SearchHit[] = []
  const history: SearchHit[] = []
  const needle = query.toLowerCase()
  const names = new Map(snapshot.projects.map((project) => [project.id, project.name]))
  const byWorkspace = new Map(snapshot.workspaces.map((workspace) => [workspace.id, workspace]))
  const bySession = new Map(snapshot.sessions.map((session) => [session.id, session]))
  const workspaceSessions = new Map<string, Session>()
  const projectSessions = new Map<string, Session>()
  for (const session of snapshot.sessions) {
    const workspace = byWorkspace.get(session.workspaceId)
    if (!workspace) {
      continue
    }
    if (current?.id === session.id || !workspaceSessions.has(workspace.id)) {
      workspaceSessions.set(workspace.id, session)
    }
    if (
      workspace.projectId &&
      (current?.id === session.id || !projectSessions.has(workspace.projectId))
    ) {
      projectSessions.set(workspace.projectId, session)
    }
    if (sessions.length < 12 && session.title.toLowerCase().includes(needle)) {
      sessions.push({
        key: session.id,
        sessionId: session.id,
        label: session.title,
        detail:
          session.id === codexBotId || session.botAvatar !== undefined
            ? 'Bots'
            : workspace.kind === 'chat'
              ? 'Chats'
              : workspace.name
      })
    }
  }
  if (needle) {
    for (const project of snapshot.projects) {
      const session = projectSessions.get(project.id)
      if (session && project.name.toLowerCase().includes(needle)) {
        projects.push({
          key: project.id,
          label: project.name,
          sessionId: session.id,
          detail: byWorkspace.get(session.workspaceId)?.name ?? ''
        })
        if (projects.length === 6) {
          break
        }
      }
    }
    for (const workspace of snapshot.workspaces) {
      const session = workspaceSessions.get(workspace.id)
      if (session && workspace.kind === 'folder' && workspace.name.toLowerCase().includes(needle)) {
        workspaces.push({
          key: workspace.id,
          label: workspace.name,
          sessionId: session.id,
          detail: names.get(workspace.projectId ?? '') ?? workspace.path
        })
        if (workspaces.length === 6) {
          break
        }
      }
    }
    for (let index = messages.length - 1; index >= 0 && history.length < 16; index--) {
      const message = messages[index]
      if (message.type !== 'user' && message.type !== 'delta' && message.type !== 'steer') {
        continue
      }
      const session = bySession.get(message.sessionId)
      const offset = message.text.toLowerCase().indexOf(needle)
      if (session && offset !== -1) {
        const start = Math.max(0, offset - 18)
        const end = offset + needle.length + 52
        const label =
          (start ? '…' : '') +
          message.text.slice(start, end).toWellFormed() +
          (end < message.text.length ? '…' : '')
        history.push({
          key: String(message.sequence),
          label,
          sessionId: session.id,
          sequence: message.sequence,
          detail: session.title
        })
      }
    }
  }
  return { projects, workspaces, sessions, history }
}

import { useEffect, useRef, useState } from 'react'
import { Archive, ArchiveRestore, GitBranch, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Snapshot } from '../../protocol'
import { busy, explain } from './session-state'
import { IconButton, type Action } from './workbench-controls'

type Selection = { projectId?: string; workspaceId?: string }
type Props = {
  snapshot: Snapshot
  target: Selection
  onClose: () => void
  onChange: (sessionId: string | null, projectId: string) => void
}

function ArchiveDialog({ snapshot, target, onClose, onChange }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const { workspaceId, projectId } = target
  const projects = new Map(snapshot.projects.map((p) => [p.id, p.name]))
  const active = snapshot.workspaces.find((w) => w.id === workspaceId)
  const sessions = snapshot.sessions.filter((s) => s.workspaceId === workspaceId)
  const archived = snapshot.archived.filter((w) => !projectId || w.projectId === projectId)
  const running = sessions.some(busy)
  const title = workspaceId ? '归档工作树' : '已归档工作树'
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  async function update(id: string, project: string) {
    setPending(true)
    setError('')
    try {
      const session = await window.nexus.archive(id, Boolean(workspaceId))
      onChange(session, project)
      onClose()
    } catch (reason) {
      setError(explain(reason))
      setPending(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(e) => (pending ? e.preventDefault() : onClose())}
      className="m-auto w-md rounded-2xl bg-popover p-5 text-sm text-popover-foreground shadow-floating backdrop:bg-foreground/15"
    >
      <header className="mb-3 flex items-center gap-2">
        <Archive className="size-4" />
        <h2 className="flex-1 font-medium">{title}</h2>
        {!pending && (
          <IconButton label="关闭" onClick={onClose}>
            <X />
          </IconButton>
        )}
      </header>
      {workspaceId ? (
        active && active.projectId ? (
          <>
            <div className="rounded-lg bg-muted px-3 py-2">
              <div className="flex items-center gap-2">
                <GitBranch className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate font-medium">{active.name}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                  {sessions.length} 个会话
                </span>
              </div>
              <p className="mt-1 font-mono text-xs break-all text-muted-foreground select-text">
                {active.path}
              </p>
            </div>
            <p className="my-4 text-settings-detail leading-relaxed">
              {running
                ? '仍有任务进行中。请先处理审批或等待任务结束。'
                : '将从所有设备的侧栏隐藏，保留会话记录、磁盘文件和 Git 分支。可在项目菜单中恢复。'}
            </p>
            <footer className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" disabled={pending} onClick={onClose}>
                取消
              </Button>
              <Button
                size="sm"
                disabled={pending || running}
                onClick={() => active.projectId && void update(active.id, active.projectId)}
              >
                归档
              </Button>
            </footer>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">工作树状态已更新。</p>
        )
      ) : (
        <ul className="max-h-72 overflow-auto">
          {archived.map((w) => (
            <li key={w.id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-accent">
              <GitBranch className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-settings-detail font-medium">
                    {projects.get(w.projectId)} / {w.name}
                  </span>
                  <span className="shrink-0 text-2xs text-muted-foreground">{w.count} 个会话</span>
                </div>
                <div
                  className="truncate font-mono text-xs text-muted-foreground select-text"
                  title={w.path}
                >
                  {w.path}
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                aria-label={`恢复 ${w.name}`}
                onClick={() => void update(w.id, w.projectId)}
              >
                <ArchiveRestore />
                恢复
              </Button>
            </li>
          ))}
          {!archived.length && <li className="text-xs text-muted-foreground">暂无已归档工作树</li>}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </dialog>
  )
}

export function useWorkspaceArchive(
  snapshot: Snapshot | undefined,
  refresh: () => void,
  created: (id: string) => void,
  expand: (id: string) => void
) {
  const [target, setTarget] = useState<Selection>()
  const projects = Map.groupBy(snapshot?.archived ?? [], (w) => w.projectId)
  return {
    projectActions(projectId: string): Action[] {
      const count = projects.get(projectId)?.length
      return count
        ? [
            {
              label: `已归档工作树 (${count})`,
              icon: <ArchiveRestore />,
              run: () => setTarget({ projectId })
            }
          ]
        : []
    },
    workspaceActions(workspaceId: string): Action[] {
      return snapshot
        ? [
            {
              label: '归档工作树',
              icon: <Archive />,
              run: () => setTarget({ workspaceId })
            }
          ]
        : []
    },
    button: projects.size > 0 && (
      <IconButton label="查看已归档工作树" onClick={() => setTarget({})}>
        <ArchiveRestore />
      </IconButton>
    ),
    dialog: snapshot && target && (
      <ArchiveDialog
        snapshot={snapshot}
        target={target}
        onChange={(sessionId, projectId) => {
          if (sessionId) {
            expand(projectId)
            created(sessionId)
          } else {
            refresh()
          }
        }}
        onClose={() => setTarget(undefined)}
      />
    )
  }
}

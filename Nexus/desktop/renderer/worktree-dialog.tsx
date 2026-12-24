import { useEffect, useRef, useState } from 'react'
import { FolderOpen, GitBranch, Layers, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { WorktreeInput, WorktreePlan } from '../../protocol/worktree'
import { explain } from './session-state'

type Props = {
  project: { id: string; name: string }
  onCreated: (id: string) => void
  onClose: () => void
}

function Preview({ plan }: { plan: WorktreePlan }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-lg bg-muted px-3 py-2.5 text-xs">
      <dt className="text-muted-foreground">新目录</dt>
      <dd className="font-mono break-all select-text">{plan.path}</dd>
      {plan.head && (
        <>
          <dt className="text-muted-foreground">来源</dt>
          <dd className="font-mono break-all select-text">{plan.root}</dd>
          <dt className="text-muted-foreground">起点</dt>
          <dd className="font-mono break-all select-text">
            <span title={plan.head}>{plan.head.slice(0, 12)}</span> → {plan.branch}
          </dd>
        </>
      )}
    </dl>
  )
}

export function WorktreeDialog({ project, onCreated, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<WorktreeInput['kind']>('folder')
  const [branch, setBranch] = useState<string>()
  const [plan, setPlan] = useState<WorktreePlan>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const git = kind === 'git'
  const ref = branch ?? (name.trim() ? `nexus/${name.trim().replace(/\s+/g, '-')}` : '')
  const ready = !!name.trim() && (!git || !!ref.trim())
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    element?.querySelector('input')?.focus()
    return () => element?.close()
  }, [])

  function reset() {
    setPlan(undefined)
    setError('')
  }
  async function perform(associate = false) {
    if (pending || (!associate && !ready)) {
      return
    }
    setPending(true)
    setError('')
    const timer = window.setTimeout(() => setWaiting(true), 250)
    try {
      if (associate) {
        const id = await window.nexus.chooseFolder(project.id)
        if (id) {
          onCreated(id)
        }
        return
      }
      const input = { projectId: project.id, name, kind, ...(git && { branch: ref }) }
      if (plan) {
        onCreated(await window.nexus.createWorktree(input, plan))
      } else {
        setPlan(await window.nexus.planWorktree(input))
      }
    } catch (reason) {
      setPlan(undefined)
      setError(explain(reason))
    } finally {
      window.clearTimeout(timer)
      setWaiting(false)
      setPending(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="worktree-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!pending) {
          onClose()
        }
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-full max-w-md overflow-auto rounded-2xl bg-popover p-0 text-xs leading-5 text-popover-foreground shadow-floating backdrop:bg-foreground/25"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void perform()
        }}
      >
        <fieldset disabled={pending} className="min-w-0 space-y-4 p-5">
          <header className="flex items-center gap-2">
            <Layers className="size-4" />
            <h2 id="worktree-title" className="shrink-0 text-sm font-semibold">
              新建工作树
            </h2>
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{project.name}</span>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost-muted"
              aria-label="关闭"
              onClick={onClose}
            >
              <X />
            </Button>
          </header>
          <div className="flex gap-1 rounded-lg bg-muted p-1">
            {(['folder', 'git'] as const).map((mode) => (
              <Button
                type="button"
                key={mode}
                size="sm"
                variant="ghost"
                aria-pressed={kind === mode}
                onClick={() => {
                  if (kind !== mode) {
                    setKind(mode)
                    reset()
                  }
                }}
                className="flex-1 text-xs text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground"
              >
                {mode === 'git' ? (
                  <>
                    <GitBranch />
                    Git 工作树
                  </>
                ) : (
                  <>
                    <Layers />
                    空目录
                  </>
                )}
              </Button>
            ))}
          </div>
          <div className="space-y-2.5">
            <label className="flex items-center gap-3">
              <span className="w-14 shrink-0">目录名称</span>
              <Input
                density="row"
                maxLength={80}
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  reset()
                }}
                placeholder="工作树名称"
              />
            </label>
            {git && (
              <label className="flex items-center gap-3">
                <span className="w-14 shrink-0">新分支</span>
                <Input
                  variant="code"
                  maxLength={160}
                  value={ref}
                  onChange={(e) => {
                    setBranch(e.target.value)
                    reset()
                  }}
                  placeholder="nexus/feature"
                />
              </label>
            )}
            <p className="text-muted-foreground">
              {git
                ? '在主目录旁从 HEAD 创建新分支，不带入未提交的更改。'
                : '在项目主目录旁创建独立空目录，不复制项目文件。'}
            </p>
          </div>
          {plan && <Preview plan={plan} />}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <footer className="flex items-center justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              type="button"
              className="mr-auto text-muted-foreground"
              onClick={() => void perform(true)}
            >
              <FolderOpen />
              关联已有目录
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={onClose}>
              取消
            </Button>
            <Button size="sm" type="submit" disabled={!ready || pending}>
              {waiting ? '处理中…' : plan ? '确认创建' : '预览'}
            </Button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  )
}

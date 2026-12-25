import { workbenchAction } from './workbench-action'
import { useState, useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { explain } from './session-state'
import type { FileQuery, FileResult } from '../../protocol/files'
import type { WorkAction, WorkResult } from '../../protocol/workbench'

type Query = Exclude<FileQuery, { kind: 'search' }>
type Props = {
  workspaceId: string
  query: Query
  result: FileResult
  navigate: (query: Query, line?: number) => void
}
type Mode = WorkAction['kind']
const labels = {
  stage: '暂存',
  unstage: '取消暂存',
  discard: '丢弃未暂存文本更改',
  edit: '编辑',
  rename: '重命名',
  delete: '删除',
  create: '新建文件',
  find: '搜索内容',
  commit: '提交',
  branch: '新建分支',
  switch: '切换分支',
  removeBranch: '删除分支',
  status: '分支'
}
export function WorkbenchTools(props: Props) {
  const { query: q, result: r } = props
  const [mode, set] = useState<Mode>()
  const actions: Mode[] =
    q.kind === 'list'
      ? ['create', 'find']
      : q.kind === 'read'
        ? ['edit', 'rename', 'delete']
        : q.kind === 'changes'
          ? ['commit', 'status']
          : q.scope === 'index'
            ? ['unstage']
            : q.scope === 'working'
              ? ['stage', 'discard']
              : []
  if (('redacted' in r && r.redacted) || (r.kind === 'changes' && !r.isRepository)) {
    return null
  }
  if (q.kind === 'diff' && !q.scope) {
    return (
      <p className="px-3 py-1 text-2xs text-muted-foreground">选择已暂存或未暂存查看可用操作</p>
    )
  }
  return (
    <div className="flex flex-wrap gap-1 px-2 py-1">
      {actions.map((a) => (
        <Button key={a} variant="ghost" size="xs" onClick={() => set(a)}>
          {labels[a]}
        </Button>
      ))}
      {mode && <ToolDialog {...props} initial={mode} close={() => set(undefined)} />}
    </div>
  )
}
function ToolDialog({
  workspaceId,
  query,
  result,
  navigate,
  initial,
  close
}: Props & { initial: Mode; close: () => void }) {
  const [mode, select] = useState<Mode>(initial)
  const [value, set] = useState(result.kind === 'read' && initial === 'edit' ? result.content : '')
  const path = 'path' in query ? (query.path ?? '') : ''
  const [name, rename] = useState(initial === 'create' ? (path ? `${path}/` : '') : path)
  const [error, fail] = useState('')
  const [pending, wait] = useState(false)
  const [info, update] = useState<WorkResult>()
  const ref = useRef<HTMLDialogElement>(null)
  const git = initial === 'status' || initial === 'commit'
  useEffect(() => {
    const el = ref.current
    el?.showModal()
    if (git) {
      void window.nexus.work(workspaceId, { kind: 'status' }).then(update, (e) => fail(explain(e)))
    }
    return () => el?.close()
  }, [git, workspaceId])
  const stamp = 'digest' in result ? result.digest : (info?.stamp ?? '')
  async function submit() {
    wait(true)
    fail('')
    try {
      const data = await window.nexus.work(
        workspaceId,
        workbenchAction(
          mode,
          path,
          name,
          stamp,
          value,
          result.kind === 'read' ? result.content : undefined
        )
      )
      if (mode === 'find') {
        update(data)
        return
      }
      if (mode === 'edit' || mode === 'create' || mode === 'rename') {
        navigate({ kind: 'read', path: mode === 'edit' ? path : name })
      } else if (mode === 'delete') {
        navigate({
          kind: 'list',
          path: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : undefined
        })
      } else {
        navigate({ kind: 'changes' })
      }
      close()
    } catch (e) {
      fail(explain(e))
    } finally {
      wait(false)
    }
  }
  const destructive = ['delete', 'discard', 'removeBranch'].includes(mode)
  const editing = mode === 'create' || mode === 'edit'
  return (
    <dialog
      ref={ref}
      aria-label={labels[mode]}
      className="m-auto w-[min(92vw,38rem)] rounded-2xl bg-popover p-5 text-sm text-popover-foreground shadow-floating backdrop:bg-foreground/15"
      onCancel={(e) => {
        e.preventDefault()
        if (!pending) {
          close()
        }
      }}
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!pending) {
            void submit()
          }
        }}
      >
        <strong>{labels[mode]}</strong>
        {git && mode !== 'status' && (
          <p className="text-xs text-muted-foreground">
            仅在信任的仓库操作，Git 可能执行仓库钩子。
          </p>
        )}
        {path && <p className="break-all text-xs text-muted-foreground">{path}</p>}
        {git && info && <p className="text-xs">当前分支 · {info.branch || '分离 HEAD'}</p>}
        {initial === 'status' && (
          <div className="space-y-2">
            <Button
              type="button"
              size="xs"
              variant="secondary"
              onClick={() => {
                select('branch')
                rename('')
              }}
            >
              新建分支
            </Button>
            <div className="max-h-52 overflow-auto">
              {info?.branches?.map((b) => (
                <div key={b} className="flex items-center gap-2 py-1">
                  <span className="flex-1 truncate">{b}</span>
                  {b !== info.branch && (
                    <>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => {
                          select('switch')
                          rename(b)
                        }}
                      >
                        切换
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => {
                          select('removeBranch')
                          rename(b)
                        }}
                      >
                        删除
                      </Button>
                    </>
                  )}
                </div>
              ))}
            </div>
            {(mode === 'switch' || mode === 'removeBranch') && (
              <p>
                {labels[mode]} · {name}
              </p>
            )}
          </div>
        )}
        {mode === 'commit' && (
          <>
            <p>将提交全部 {info?.staged?.length ?? 0} 个已暂存文件</p>
            <pre className="max-h-36 overflow-auto text-xs">{info?.staged?.join('\n')}</pre>
            <Textarea
              aria-label="提交说明"
              placeholder="提交说明"
              value={value}
              onChange={(e) => set(e.target.value)}
              required
            />
          </>
        )}
        {['rename', 'create', 'branch'].includes(mode) && (
          <Input aria-label="名称" value={name} onChange={(e) => rename(e.target.value)} required />
        )}
        {editing && (
          <Textarea
            aria-label="文件内容"
            className="h-[45vh] resize-none font-mono text-xs"
            spellCheck={false}
            value={value}
            onChange={(e) => set(e.target.value)}
          />
        )}
        {mode === 'find' && (
          <>
            <Input
              aria-label="搜索内容"
              placeholder="输入要查找的文字"
              value={value}
              onChange={(e) => set(e.target.value)}
              required
            />
            <div className="max-h-[50vh] overflow-auto">
              {info?.hits?.map((h) => (
                <Button
                  key={JSON.stringify([h.path, h.line])}
                  type="button"
                  className="w-full justify-start text-xs"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    navigate({ kind: 'read', path: h.path }, h.line)
                    close()
                  }}
                >
                  <span className="truncate">
                    {h.path} · {h.line}　{h.text}
                  </span>
                </Button>
              ))}
              {info?.hits?.length === 0 && '没有匹配的内容'}
              {info?.truncated && '仅显示部分结果'}
            </div>
          </>
        )}
        {destructive && (
          <p className="text-xs text-destructive">请核对目标。此操作无法在工作台撤销。</p>
        )}
        {error && (
          <p role="alert" className="whitespace-pre-wrap text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={close}>
            取消
          </Button>
          {mode !== 'status' && (
            <Button
              size="sm"
              type="submit"
              variant={destructive ? 'destructive' : 'default'}
              disabled={pending || (git && !info) || (mode === 'commit' && !info?.staged?.length)}
            >
              {editing ? '保存' : mode === 'find' ? '搜索' : `确认${labels[mode]}`}
            </Button>
          )}
        </div>
      </form>
    </dialog>
  )
}

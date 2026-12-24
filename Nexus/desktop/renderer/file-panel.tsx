import { useEffect, useState } from 'react'
import { ChevronLeft, FileText, FolderClosed, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { FileChange, FileQuery, FileResult } from '../../protocol/files'
import { DocumentText, Notice } from './document-text'
import { useCitations } from './citations'
import { explain } from './session-state'

type PanelProps = {
  viewKey: string
  workspaceId: string
  mode: 'files' | 'changes'
  target?: { path: string; line?: number; column?: number }
}
type Query = Exclude<FileQuery, { kind: 'search' }>
const changeDetails = {
  added: ['新增', 'text-status-success'],
  deleted: ['删除', 'text-destructive'],
  modified: ['修改', 'text-status-warning-foreground'],
  conflict: ['冲突', 'text-destructive']
} satisfies Record<FileChange['status'], [string, string]>

export { DocumentText } from './document-text'

function PanelContent({
  workspaceId,
  query,
  target,
  navigate
}: {
  workspaceId: string
  query: Query
  target?: PanelProps['target']
  navigate: (next: Query) => void
}) {
  const { drag } = useCitations()
  const [result, setResult] = useState<FileResult>()
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let active = true
    const timer = setTimeout(() => setNotice('读取中…'), 200)
    void window.nexus
      .files(workspaceId, query)
      .then(
        (value) => {
          if (active) {
            setResult(value)
          }
        },
        (error: unknown) => {
          if (active) {
            clearTimeout(timer)
            setNotice(explain(error))
          }
        }
      )
      .finally(() => clearTimeout(timer))
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [workspaceId, query])
  if (!result || result.kind === 'search') {
    return <Notice>{notice}</Notice>
  }
  if (result.kind === 'diff' || result.kind === 'read') {
    return (
      <>
        {result.redacted && (
          <p className="bg-muted px-3 py-1 text-2xs text-muted-foreground">
            已隐藏疑似凭据，行号及差异可能与原文件不同
          </p>
        )}
        <DocumentText
          source={
            !result.redacted && query.kind === result.kind
              ? { path: query.path, file: result }
              : undefined
          }
          content={result.content}
          diff={result.kind === 'diff'}
          target={target}
        />
      </>
    )
  }
  if (result.kind === 'changes' && !result.isRepository) {
    return <Notice>当前工作区是普通目录，没有 Git 变更记录</Notice>
  }
  if (!result.entries.length && !result.truncated) {
    return <Notice>{result.kind === 'changes' ? '没有可显示的变更' : '没有可显示的文件'}</Notice>
  }
  const directory = query.kind === 'list' && query.path ? `${query.path}/` : ''
  return (
    <div className="min-h-0 flex-1 overflow-auto px-2 py-1">
      {result.kind === 'list'
        ? result.entries.map(({ name, isDirectory }) => {
            const Icon = isDirectory ? FolderClosed : FileText
            return (
              <Button
                {...(!isDirectory && drag({ kind: 'read', path: directory + name }))}
                key={name}
                title={name}
                variant="ghost-inset"
                size="toolbar"
                className="w-full justify-start font-normal"
                onClick={() =>
                  navigate({ kind: isDirectory ? 'list' : 'read', path: directory + name })
                }
              >
                <Icon className="size-3.5 text-muted-foreground" />
                <span className="truncate">{name}</span>
              </Button>
            )
          })
        : result.entries.map(({ path, status }) => {
            const [label, color] = changeDetails[status]
            const split = path.lastIndexOf('/')
            return (
              <Button
                {...drag({ kind: 'diff', path })}
                key={path}
                title={path}
                variant="ghost-inset"
                size="toolbar"
                className="w-full justify-start font-normal"
                onClick={() => navigate({ kind: 'diff', path })}
              >
                <FileText className="size-3.5 text-muted-foreground" />
                <span className="truncate">{path.slice(split + 1)}</span>
                {split > 0 && (
                  <span className="min-w-0 truncate text-2xs text-muted-foreground">
                    {path.slice(0, split)}
                  </span>
                )}
                <span className={`ml-auto shrink-0 text-2xs ${color}`}>{label}</span>
              </Button>
            )
          })}
      {result.truncated && <Notice>当前仅显示部分结果</Notice>}
    </div>
  )
}

export function FilePanel({ workspaceId, mode, target, viewKey }: PanelProps) {
  const [query, setQuery] = useState<Query>(() => {
    const saved = localStorage.getItem(viewKey) ?? ''
    const path = saved.slice(5)
    if (mode === 'changes') {
      return path && saved.startsWith('diff:') ? { kind: 'diff', path } : { kind: 'changes' }
    }
    if (path && saved.startsWith('read:')) {
      return { kind: 'read', path }
    }
    return path && saved.startsWith('list:') ? { kind: 'list', path } : { kind: 'list' }
  })
  function navigate(query: Query) {
    if (query.kind === 'changes' || !query.path) {
      localStorage.removeItem(viewKey)
    } else {
      localStorage.setItem(viewKey, `${query.kind}:${query.path}`)
    }
    setQuery(query)
  }
  const [revision, refresh] = useState(0)
  const path = query.kind === 'changes' ? undefined : query.path
  const title = path || (mode === 'changes' ? '工作区变更' : '根目录')
  function back() {
    if (mode === 'changes') {
      navigate({ kind: 'changes' })
    } else if (path?.includes('/')) {
      navigate({ kind: 'list', path: path.slice(0, path.lastIndexOf('/')) })
    } else {
      navigate({ kind: 'list' })
    }
  }
  return (
    <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden text-xs">
      <header className="flex min-h-9 items-center gap-1 border-b border-border px-2">
        {path && (
          <Button
            variant="ghost-muted"
            size="icon-toolbar"
            aria-label="返回上级"
            title="返回上级"
            onClick={back}
          >
            <ChevronLeft className="size-4" />
          </Button>
        )}
        <span className="min-w-0 flex-1 truncate px-1 font-medium" title={title}>
          {title}
        </span>
        <span className="shrink-0 text-2xs text-muted-foreground">
          {mode === 'changes' ? 'HEAD ↔ 本地' : '只读'}
        </span>
        <Button
          variant="ghost-muted"
          size="icon-toolbar"
          aria-label="刷新"
          title="刷新"
          onClick={() => refresh((value) => value + 1)}
        >
          <RefreshCw className="size-3.5" />
        </Button>
      </header>
      <PanelContent
        key={JSON.stringify([query, revision])}
        workspaceId={workspaceId}
        query={query}
        target={path === target?.path ? target : undefined}
        navigate={navigate}
      />
    </section>
  )
}

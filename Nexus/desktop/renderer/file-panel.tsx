import { InsertDraft } from './tool-draft'
import { PanelContent } from './file-panel-content'
import { useState } from 'react'
import { ChevronLeft, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { FileQuery } from '../../protocol/files'
export { DocumentText } from './document-text'
type PanelProps = {
  local: boolean
  viewKey: string
  workspaceId: string
  mode: 'files' | 'changes'
  target?: { path: string; line?: number; column?: number }
}
type Query = Exclude<FileQuery, { kind: 'search' }>
export function FilePanel({ local, workspaceId, mode, target, viewKey }: PanelProps) {
  const [query, setQuery] = useState<Query>(() => {
    const saved = localStorage.getItem(viewKey) ?? ''
    const path = saved.slice(5)
    if (mode === 'changes') {
      if (saved.startsWith('staged:')) {
        return { kind: 'diff', scope: 'index', path: saved.slice(7) }
      }
      if (saved.startsWith('working:')) {
        return { kind: 'diff', scope: 'working', path: saved.slice(8) }
      }
      return path && saved.startsWith('diff:') ? { kind: 'diff', path } : { kind: 'changes' }
    }
    if (path && saved.startsWith('read:')) {
      return { kind: 'read', path }
    }
    return path && saved.startsWith('list:') ? { kind: 'list', path } : { kind: 'list' }
  })
  const [hit, focusLine] = useState<PanelProps['target']>()
  function navigate(query: Query, line?: number) {
    focusLine(line && query.kind === 'read' ? { path: query.path, line } : undefined)
    refresh((v) => v + 1)
    if (query.kind === 'changes' || !query.path) {
      localStorage.removeItem(viewKey)
    } else {
      const view =
        query.kind === 'diff' && query.scope
          ? query.scope === 'index'
            ? 'staged'
            : 'working'
          : query.kind
      localStorage.setItem(viewKey, `${view}:${query.path}`)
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
        {path && <InsertDraft label="插入相对路径" read={() => path} />}
        <span className="shrink-0 text-2xs text-muted-foreground">
          {mode === 'changes'
            ? query.kind === 'diff'
              ? query.scope === 'index'
                ? 'HEAD ↔ 暂存区'
                : query.scope === 'working'
                  ? '暂存区 ↔ 工作区'
                  : 'HEAD ↔ 工作区'
              : 'Git'
            : local
              ? ''
              : '只读'}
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
      {query.kind === 'diff' && (
        <div className="flex gap-1 px-2">
          {([undefined, 'index', 'working'] as const).map((scope) => (
            <Button
              size="xs"
              variant={scope === query.scope ? 'secondary' : 'ghost'}
              key={scope ?? 'all'}
              onClick={() => navigate({ ...query, scope })}
            >
              {scope === 'index' ? '已暂存' : scope ? '未暂存' : '全部'}
            </Button>
          ))}
        </div>
      )}
      <PanelContent
        local={local}
        key={JSON.stringify([query, revision])}
        workspaceId={workspaceId}
        query={query}
        target={hit ?? (path === target?.path ? target : undefined)}
        navigate={navigate}
      />
    </section>
  )
}

import { WorkbenchTools } from './workbench-tools'
import { useEffect, useState } from 'react'
import { FileText, FolderClosed } from 'lucide-react'

import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import type { FileChange, FileQuery, FileResult } from '../../protocol/files'
import { DocumentText, Notice } from './document-text'
import { useCitations } from './citations'
import { explain } from './session-state'

type PanelProps = {
  local: boolean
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

export function PanelContent({
  local,
  workspaceId,
  query,
  target,
  navigate
}: {
  local: boolean
  workspaceId: string
  query: Query
  target?: PanelProps['target']
  navigate: (next: Query, line?: number) => void
}) {
  const [filter, filterBy] = useState('')
  const [scope, limit] = useState('all')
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
  const tools = local && <WorkbenchTools {...{ workspaceId, query, result, navigate }} />
  if (result.kind === 'diff' || result.kind === 'read') {
    return (
      <>
        {tools}
        {result.redacted && (
          <p className="bg-muted px-3 py-1 text-2xs text-muted-foreground">
            已隐藏疑似凭据，行号及差异可能与原文件不同
          </p>
        )}
        <DocumentText
          source={
            !result.redacted &&
            !(query.kind === 'diff' && query.scope) &&
            query.kind === result.kind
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
    return (
      <>
        {tools}
        <Notice>{result.kind === 'changes' ? '没有可显示的变更' : '没有可显示的文件'}</Notice>
      </>
    )
  }
  const duplicates = new Set<string>()
  const seen = new Set<string>()
  if (result.kind === 'changes') {
    for (const entry of result.entries) {
      if (seen.has(entry.path)) {
        duplicates.add(entry.path)
      }
      seen.add(entry.path)
    }
  }
  const directory = query.kind === 'list' && query.path ? `${query.path}/` : ''
  return (
    <>
      {tools}
      <div className="flex gap-1 px-2 pb-1">
        <Input
          className="h-7 min-w-0 text-xs"
          aria-label="筛选文件"
          placeholder={result.kind === 'list' ? '筛选当前目录' : '筛选变更路径'}
          value={filter}
          onChange={(e) => filterBy(e.target.value)}
        />
        {result.kind === 'changes' && (
          <select
            className="bg-background text-xs"
            aria-label="变更范围"
            value={scope}
            onChange={(e) => limit(e.target.value)}
          >
            <option value="all">全部 · {result.entries.length}</option>
            <option value="index">已暂存 · {result.entries.filter((e) => e.staged).length}</option>
            <option value="working">
              未暂存 · {result.entries.filter((e) => e.unstaged).length}
            </option>
          </select>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 py-1">
        {result.kind === 'list'
          ? result.entries
              .filter((e) => e.name.toLowerCase().includes(filter.toLowerCase()))
              .map(({ name, isDirectory }) => {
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
          : result.entries
              .filter(
                (e) =>
                  e.path.toLowerCase().includes(filter.toLowerCase()) &&
                  (scope === 'all' || (scope === 'index' ? e.staged : e.unstaged))
              )
              .map(({ path, status, staged, unstaged }) => {
                const range =
                  scope === 'all' && duplicates.has(path) ? (staged ? 'index' : 'working') : scope
                const [label, color] = changeDetails[status]
                const split = path.lastIndexOf('/')
                return (
                  <Button
                    {...(range === 'all' && drag({ kind: 'diff', path }))}
                    key={range + path}
                    title={path}
                    variant="ghost-inset"
                    size="toolbar"
                    className="w-full justify-start font-normal"
                    onClick={() =>
                      navigate({
                        kind: 'diff',
                        path,
                        scope: range === 'index' || range === 'working' ? range : undefined
                      })
                    }
                  >
                    <FileText className="size-3.5 text-muted-foreground" />
                    <span className="truncate">{path.slice(split + 1)}</span>
                    {split > 0 && (
                      <span className="min-w-0 truncate text-2xs text-muted-foreground">
                        {path.slice(0, split)}
                      </span>
                    )}
                    <span className={`ml-auto shrink-0 text-2xs ${color}`}>
                      {scope === 'all' && range === 'working'
                        ? '未暂存 · '
                        : scope === 'all' && staged
                          ? unstaged
                            ? '部分暂存 · '
                            : '已暂存 · '
                          : ''}
                      {label}
                    </span>
                  </Button>
                )
              })}
        {result.truncated && <Notice>当前仅显示部分结果</Notice>}
      </div>
    </>
  )
}

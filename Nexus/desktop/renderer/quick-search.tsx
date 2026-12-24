import { useEffect, useMemo, useRef, useState } from 'react'
import { Command } from 'cmdk'
import * as Dialog from 'radix-ui/dialog'
import {
  CornerDownLeft,
  FileText,
  Folder,
  Layers,
  MessageSquare,
  Search,
  TextSearch,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  COMMAND_ITEM_BASE_CLASS,
  commandGroupVariants
} from '@/components/ui/command-list-variants'
import { cn } from '@/lib/class-names'
import { handleImeOverlayEscape } from '@/lib/text-input/ime/ime-overlay-escape'
import type { Session, Snapshot } from '../../protocol'
import {
  mergeSessionDeltas,
  searchFileTarget,
  searchSnapshot,
  type SearchHit
} from './search-snapshot'

type QuickSearchProps = {
  snapshot: Snapshot
  current?: Session
  local: boolean
  onClose: () => void
  onSession: (sessionId: string, sequence?: number) => void
  onFile: (workspaceId: string, target: { path: string; line?: number; column?: number }) => void
}

type Paths = { key: string; paths: string[]; status: string }

function useFileSearch(hostId: string, workspaceId?: string, path?: string) {
  const [result, setResult] = useState<Paths>()
  const key = `${hostId}:${workspaceId}:${path}`
  useEffect(() => {
    if (!workspaceId || !path) {
      return
    }
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const response = await window.nexus.files(workspaceId, { kind: 'search', query: path })
        if (!cancelled && response.kind === 'search') {
          setResult({
            key,
            paths: response.paths,
            status: response.truncated ? '仅显示部分文件' : ''
          })
        }
      } catch {
        if (!cancelled) {
          setResult({ key, paths: [], status: '暂时无法搜索文件' })
        }
      }
    }, 150)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [key, path, workspaceId])
  return result?.key === key ? result : undefined
}

function Match({ text, query }: { text: string; query: string }) {
  const start = text.toLowerCase().indexOf(query.toLowerCase())
  if (!query || start === -1) {
    return text
  }
  const end = start + query.length
  return (
    <>
      {text.slice(0, start)}
      <mark className="rounded-sm bg-theme-accent/15 font-medium text-foreground">
        {text.slice(start, end)}
      </mark>
      {text.slice(end)}
    </>
  )
}

const itemClass = cn(
  COMMAND_ITEM_BASE_CLASS,
  'group cursor-pointer rounded-md py-2 text-settings-detail data-[selected=true]:bg-foreground/13 data-[selected=true]:text-foreground data-[selected=true]:ring-1 data-[selected=true]:ring-foreground/19 data-[selected=true]:ring-inset dark:data-[selected=true]:bg-accent dark:data-[selected=true]:ring-foreground/16'
)

export function QuickSearch({
  snapshot,
  current,
  local,
  onClose,
  onSession,
  onFile
}: QuickSearchProps) {
  const [input, setInput] = useState('')
  const query = input.trim()
  const restore = useRef<HTMLElement | null>(null)
  const workspace =
    local && current
      ? snapshot.workspaces.find((w) => w.id === current.workspaceId && w.kind === 'folder')
      : undefined
  const target = workspace && searchFileTarget(query)
  const files = useFileSearch(snapshot.hostId, workspace?.id, target?.path)
  const loading = target && !files
  const paths = files?.paths ?? []
  const direct =
    target?.direct && !paths.includes(target.path) && (!paths.length || /^\.[/\\]/.test(query))
  const hasQuery = !!query
  const messages = useMemo(
    () => (hasQuery ? mergeSessionDeltas(snapshot.events) : []),
    [snapshot.events, hasQuery]
  )
  const hits = useMemo(
    () => searchSnapshot(snapshot, messages, query, current),
    [snapshot, messages, query, current]
  )
  const scope = workspace ? `文件范围 · ${workspace.name}` : '仅搜索已同步内容'
  const status = loading
    ? '查找文件中…'
    : files?.status || (snapshot.hasMore ? '历史同步中…' : scope)

  function select(action: () => void) {
    restore.current = null
    onClose()
    action()
  }

  function group(heading: string, Icon: LucideIcon, items: SearchHit[]) {
    if (!items.length) {
      return null
    }
    return (
      <Command.Group heading={heading} className={commandGroupVariants()}>
        {items.map((item) => (
          <Command.Item
            key={item.key}
            value={`${heading}:${item.key}`}
            className={itemClass}
            onSelect={() => select(() => onSession(item.sessionId, item.sequence))}
          >
            <Icon className="size-4 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">
              <Match text={item.label} query={query} />
            </span>
            <span className="max-w-[36%] truncate text-xs text-muted-foreground">
              {item.detail}
            </span>
            <CornerDownLeft className="size-3.5 text-muted-foreground opacity-0 group-data-[selected=true]:opacity-100" />
          </Command.Item>
        ))}
      </Command.Group>
    )
  }

  const fileGroup = workspace && target && (paths.length > 0 || direct) && (
    <Command.Group heading="文件" className={commandGroupVariants()}>
      {(direct ? [target.path, ...paths] : paths).map((path) => (
        <Command.Item
          key={path}
          value={`file:${path}`}
          className={itemClass}
          onSelect={() => select(() => onFile(workspace.id, { path, ...target.position }))}
        >
          <FileText className="size-4 text-muted-foreground" />
          <span dir="rtl" className="min-w-0 flex-1 truncate text-left font-mono text-xs">
            <bdi dir="ltr">
              <Match text={path} query={target.path} />
            </bdi>
          </span>
          {direct && path === target.path && (
            <span className="text-xs text-muted-foreground">直接打开</span>
          )}
          {target.position.line && (
            <span className="text-xs text-muted-foreground">
              第 {target.position.line} 行
              {target.position.column && ` · 第 ${target.position.column} 列`}
            </span>
          )}
          <CornerDownLeft className="size-3.5 text-muted-foreground opacity-0 group-data-[selected=true]:opacity-100" />
        </Command.Item>
      ))}
    </Command.Group>
  )

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/25" />
        <Dialog.Content
          className="fixed top-[14vh] left-1/2 z-50 w-[640px] max-w-[94vw] -translate-x-1/2 overflow-hidden rounded-xl border border-floating-border bg-popover text-popover-foreground shadow-floating"
          aria-describedby={undefined}
          onEscapeKeyDown={handleImeOverlayEscape}
          onOpenAutoFocus={() => {
            restore.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            restore.current?.focus({ preventScroll: true })
          }}
        >
          <Dialog.Title className="sr-only">快捷搜索 · {snapshot.hostName}</Dialog.Title>
          <Command label="搜索当前主机" shouldFilter={false} loop vimBindings={false}>
            <div className="flex items-center gap-2.5 border-b border-border px-4">
              <Search className="size-4 text-muted-foreground" />
              <Command.Input
                value={input}
                onValueChange={setInput}
                maxLength={256}
                placeholder={
                  workspace
                    ? '搜索项目、工作树、会话、历史消息或文件'
                    : '搜索项目、工作树、会话或历史消息'
                }
                className="h-12 min-w-0 flex-1 bg-transparent pr-12 text-sm placeholder:text-muted-foreground focus-visible:outline-none"
              />
            </div>
            <Command.List className="max-h-[min(56vh,440px)] overflow-y-auto overscroll-contain p-1">
              {target?.direct && fileGroup}
              {group('项目', Folder, hits.projects)}
              {group('工作树', Layers, hits.workspaces)}
              {group('会话', MessageSquare, hits.sessions)}
              {group('历史消息', TextSearch, hits.history)}
              {!target?.direct && fileGroup}
              <Command.Empty className="py-9 text-center text-settings-detail text-muted-foreground">
                {loading ? '正在搜索…' : query ? '没有匹配的结果' : '输入关键词开始搜索'}
              </Command.Empty>
            </Command.List>
            <div className="flex items-center gap-2 border-t border-border px-4 py-2 text-2xs text-muted-foreground">
              <span className="max-w-[40%] truncate">{snapshot.hostName}</span>
              <span role="status" className="ml-auto truncate">
                {status}
              </span>
            </div>
          </Command>
          <Dialog.Close asChild>
            <Button
              variant="ghost"
              size="xs"
              className="absolute top-3 right-3 text-muted-foreground"
            >
              关闭
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

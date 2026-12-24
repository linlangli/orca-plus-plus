import { useEffect, useRef, useState } from 'react'
import { Command } from 'cmdk'
import { FileText, Search } from 'lucide-react'
import { itemClass, Match, useFileSearch } from './file-search'

export default function CitationPicker({
  hostId,
  workspaceId,
  select
}: {
  hostId: string
  workspaceId: string
  select: (path: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  const [query, setQuery] = useState('')
  const files = useFileSearch(hostId, workspaceId, query.trim())
  return (
    <Command label="引用工作树文件" shouldFilter={false} loop vimBindings={false}>
      <div className="flex items-center gap-2 border-b border-border px-3">
        <Search className="size-4 text-muted-foreground" />
        <Command.Input
          ref={input}
          value={query}
          onValueChange={setQuery}
          maxLength={256}
          placeholder="搜索当前工作树文件"
          className="h-10 min-w-0 flex-1 bg-transparent text-settings-detail placeholder:text-muted-foreground focus-visible:outline-none"
        />
      </div>
      <Command.List className="max-h-52 overflow-y-auto overscroll-contain p-1">
        {files?.paths.map((path) => (
          <Command.Item key={path} value={path} className={itemClass} onSelect={() => select(path)}>
            <FileText className="size-3.5 text-muted-foreground" />
            <span dir="rtl" className="truncate text-left font-mono text-xs" title={path}>
              <bdi dir="ltr">
                <Match text={path} query={query.trim()} />
              </bdi>
            </span>
          </Command.Item>
        ))}
        <Command.Empty className="py-5 text-center text-xs text-muted-foreground">
          {!files
            ? '正在读取…'
            : files.status || (query.trim() ? '没有匹配的文件' : '输入文件名搜索子目录')}
        </Command.Empty>
      </Command.List>
    </Command>
  )
}

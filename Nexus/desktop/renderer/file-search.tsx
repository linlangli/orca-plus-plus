import { useState, useEffect } from 'react'
import { COMMAND_ITEM_BASE_CLASS } from '@/components/ui/command-list-variants'
import { cn } from '@/lib/class-names'
type Paths = { key: string; paths: string[]; status: string }

export function useFileSearch(hostId: string, workspaceId?: string, path?: string) {
  const [result, setResult] = useState<Paths>()
  const key = JSON.stringify([hostId, workspaceId, path])
  useEffect(() => {
    if (!workspaceId || path === undefined) {
      return
    }
    let cancelled = false
    const timer = window.setTimeout(
      async () => {
        try {
          const response = await window.nexus.files(
            workspaceId,
            path ? { kind: 'search', query: path } : { kind: 'list' }
          )
          if (!cancelled && (response.kind === 'search' || response.kind === 'list')) {
            setResult({
              key,
              paths:
                response.kind === 'list'
                  ? response.entries.filter((e) => !e.isDirectory).map((e) => e.name)
                  : response.paths,
              status: response.truncated ? '仅显示部分文件' : ''
            })
          }
        } catch {
          if (!cancelled) {
            setResult({ key, paths: [], status: '暂时无法搜索文件' })
          }
        }
      },
      path ? 150 : 0
    )
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [key, path, workspaceId])
  return result?.key === key ? result : undefined
}

export function Match({ text, query }: { text: string; query: string }) {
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

export const itemClass = cn(
  COMMAND_ITEM_BASE_CLASS,
  'group cursor-pointer rounded-md py-2 text-settings-detail data-[selected=true]:bg-foreground/13 data-[selected=true]:text-foreground data-[selected=true]:ring-1 data-[selected=true]:ring-foreground/19 data-[selected=true]:ring-inset dark:data-[selected=true]:bg-accent dark:data-[selected=true]:ring-foreground/16'
)

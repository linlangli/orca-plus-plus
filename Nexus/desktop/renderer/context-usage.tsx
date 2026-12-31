import { useMemo } from 'react'
import { ChartPie, ListOrdered, MessagesSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Session, Snapshot } from '../../protocol'
import type { ContextReport } from '../../protocol/routing'
export function ContextUsage({
  session,
  snapshot,
  usage
}: {
  session: Session
  snapshot: Snapshot
  usage?: ContextReport
}) {
  const events = useMemo(
    () => snapshot.events.filter((e) => e.sessionId === session.id),
    [session.id, snapshot.events]
  )
  const used = usage?.usedTokens
  const capacity = usage?.windowTokens
  const ratio = used && capacity ? Math.min(100, Math.round((used / capacity) * 100)) : undefined
  if (!session.runId && !session.hasCarry && !session.sources.length) {
    return null
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="xs"
          variant="ghost-muted"
          aria-label="查看上下文用量"
          className="shrink-0 gap-1"
        >
          <ChartPie className="size-3.5" />
          {ratio === undefined ? '上下文' : `${ratio}%`}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-72 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl bg-popover p-4 text-xs shadow-floating"
        align="end"
        side="top"
        sideOffset={8}
        aria-label="会话上下文"
      >
        <div className="flex items-center justify-between gap-2 font-semibold">
          会话上下文
          {ratio !== undefined && (
            <span className="text-2xs font-medium tabular-nums text-muted-foreground">
              已用 {ratio}%
            </span>
          )}
        </div>
        <div className="space-y-2">
          {used ? (
            <p className="tabular-nums text-muted-foreground">
              {!capacity && '最近请求输入 '}
              <span className="font-medium text-foreground">{used.toLocaleString()}</span>
              {capacity && ` / ${capacity.toLocaleString()}`} Tokens
            </p>
          ) : (
            <p className="text-muted-foreground">该模型暂未返回上下文用量</p>
          )}
          {ratio !== undefined && (
            <div
              role="progressbar"
              aria-label="已用上下文"
              aria-valuenow={ratio}
              className="h-1 overflow-hidden rounded-full bg-foreground/10"
            >
              <div className="h-full rounded-full bg-theme-accent" style={{ width: `${ratio}%` }} />
            </div>
          )}
          {usage && (
            <p className="text-2xs text-muted-foreground">
              当前账户与模型上次完成时的用量 · 不含草稿
            </p>
          )}
        </div>
        <div className="space-y-1.5 border-t border-border pt-2.5 text-2xs tabular-nums text-muted-foreground">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <MessagesSquare className="size-3.5" />
              会话记录 {events.filter((e) => e.type === 'user').length} 轮
            </span>
            <span className="flex items-center gap-1.5">
              <ListOrdered className="size-3.5" />
              排队 {session.queue.items.length} 条
            </span>
          </div>
          {session.hasCarry && <p>已带入分支历史</p>}
          {!!session.sources.length && <p>合并来源 · {session.sources.length} 个会话</p>}
        </div>
      </PopoverContent>
    </Popover>
  )
}

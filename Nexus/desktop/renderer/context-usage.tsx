import { useMemo } from 'react'
import { ChartPie } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Session, Snapshot } from '../../protocol'
export function ContextUsage({ session, snapshot }: { session: Session; snapshot: Snapshot }) {
  const events = useMemo(
    () => snapshot.events.filter((e) => e.sessionId === session.id),
    [session.id, snapshot.events]
  )
  const report = events.findLast((e) => e.type === 'notice' && e.text.startsWith('上下文 · '))
  const match = report?.text.match(/(\d+) \/ (\d+) Tokens/)
  const used = Number(match?.[1])
  const capacity = Number(match?.[2])
  const ratio = capacity > 0 ? Math.min(100, Math.round((used / capacity) * 100)) : undefined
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
      <PopoverContent className="w-64 space-y-2 text-xs" align="end" side="top">
        <strong>会话上下文</strong>
        <p className="text-muted-foreground">
          {report ? report.text.replace('上下文 · ', '') : '执行器暂未返回上下文用量'}
        </p>
        {ratio !== undefined && (
          <progress className="h-1.5 w-full" max={100} value={ratio} aria-label="已用上下文" />
        )}
        {report && (
          <p>{report.runId === session.runId ? '当前轮次' : '上次报告'} · 不含未发送的草稿</p>
        )}
        <p>
          已同步 {events.filter((e) => e.type === 'user').length} 轮 · 排队{' '}
          {session.queue.items.length} 条
        </p>
        {session.hasCarry && <p>已带入分支历史</p>}
        {!!session.sources.length && <p>合并来源 · {session.sources.length} 个会话</p>}
      </PopoverContent>
    </Popover>
  )
}

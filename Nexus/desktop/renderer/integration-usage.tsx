import type { Integration, IntegrationView } from '../../protocol/integrations'
const day = 86400000
export function usageForPeriod(entries: Integration[], period: number, today: number) {
  const start = today - period + 1
  return entries.map((e) => {
    const buckets = Object.entries(e.history || {}).filter(([date]) => Number(date) >= start)
    return {
      ...e,
      calls: buckets.reduce((n, [, v]) => n + v.calls, 0),
      duration: buckets.reduce((n, [, v]) => n + v.duration, 0)
    }
  })
}
export function IntegrationUsage({
  items,
  today,
  period,
  scope,
  span,
  restrict,
  targets
}: {
  items: Integration[]
  today: number
  period: number
  scope: string
  span: (n: number) => void
  restrict: (id: string) => void
  targets: IntegrationView['targets']
}) {
  const days = Array.from({ length: period }, (_, i) => {
    const date = today - period + i + 1
    let calls = 0,
      duration = 0,
      failures = 0
    for (const item of items) {
      const bucket = item.history?.[date]
      if (bucket) {
        calls += bucket.calls
        duration += bucket.duration
        failures += bucket.failures
      }
    }
    return { date, calls, duration, failures }
  })
  const count = days.reduce((n, v) => n + v.calls, 0)
  const duration = days.reduce((n, v) => n + v.duration, 0)
  const metrics = [
    { label: '调用次数', value: count.toLocaleString(), series: days.map((v) => v.calls) },
    {
      label: '平均耗时',
      value: count ? `${Math.round(duration / count)} ms` : '—',
      series: days.map((v) => (v.calls ? v.duration / v.calls : 0))
    },
    {
      label: '失败次数',
      value: days.reduce((n, v) => n + v.failures, 0),
      series: days.map((v) => v.failures)
    }
  ]
  const select = 'max-w-40 rounded-md border border-border bg-background px-2 py-1 text-xs'
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-muted-foreground">
        <span className="mr-auto">
          {items.length} 项 · {items.filter((t) => t.enabled).length} 项已启用
        </span>
        <select
          aria-label="筛选范围"
          className={select}
          value={scope}
          onChange={(e) => restrict(e.target.value)}
        >
          <option value="">全部范围</option>
          <option value="global">全局</option>
          {targets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.bot ? '机器人' : '项目'} · {t.name}
            </option>
          ))}
        </select>
        <select
          aria-label="统计周期"
          className={select}
          value={period}
          onChange={(e) => span(Number(e.target.value))}
        >
          <option value="7">近 7 天</option>
          <option value="30">近 30 天</option>
        </select>
      </div>
      <div className="my-4 grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-muted/30 py-3">
        {metrics.map(({ label, value, series }) => {
          const max = Math.max(1, ...series)
          return (
            <div className="min-w-0 px-3" key={label}>
              <div className="text-muted-foreground">{label}</div>
              <div className="my-1 text-base font-semibold tabular-nums">{value}</div>
              <div className="flex h-9 items-end gap-px" aria-label={`${label}走势`}>
                {series.map((v, i) => (
                  <div
                    key={days[i].date}
                    title={`${new Date(days[i].date * day).toISOString().slice(0, 10)} UTC · ${Math.round(v)}`}
                    className={v ? 'flex-1 rounded-t-sm bg-foreground/60' : 'h-px flex-1 bg-border'}
                    style={v ? { height: `${Math.max(5, (v / max) * 100)}%` } : undefined}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

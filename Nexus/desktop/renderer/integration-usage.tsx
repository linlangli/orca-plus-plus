import { Button } from '@/components/ui/button'
import type { Integration, IntegrationView } from '../../protocol/integrations'
const day = 86400000
export function usageForPeriod(entries: Integration[], period: number, today: number) {
  const start = today - period + 1
  return entries.map((e) => {
    const buckets = Object.entries(e.history || {}).filter(([date]) => Number(date) >= start)
    const calls = buckets.reduce((n, [, v]) => n + v.calls, 0)
    const measured = buckets.reduce((n, [, v]) => n + (v.measuredCalls ?? 0), 0)
    const tokens = buckets.reduce((n, [, v]) => n + (v.estimatedTokens ?? 0), 0)
    return {
      ...e,
      measured,
      tokens,
      calls,
      duration: buckets.reduce((n, [, v]) => n + v.duration, 0)
    }
  })
}
type Usage = ReturnType<typeof usageForPeriod>[number]
function metricsFor(skill: boolean) {
  return [
    ['calls', skill ? '加载' : '调用'],
    ['tokens', 'Token'],
    ['average', '平均 Token'],
    ['duration', '平均耗时']
  ] as const
}
export type Metric = ReturnType<typeof metricsFor>[number][0]
function score(e: Usage, k: Metric) {
  if (k === 'calls') {
    return e.calls
  }
  if (k === 'duration') {
    return e.calls ? e.duration / e.calls : undefined
  }
  if (!e.measured) {
    return undefined
  }
  return k === 'tokens' ? e.tokens : e.tokens / e.measured
}
export function compareUsage(a: Usage, b: Usage, k: Metric, desc: boolean) {
  const x = score(a, k),
    y = score(b, k)
  if (x === undefined || y === undefined) {
    return Number(x === undefined) - Number(y === undefined)
  }
  return (x - y) * (desc ? -1 : 1)
}
function metricValue(e: Usage, k: Metric) {
  const value = score(e, k)
  if (value === undefined) {
    return e.calls ? '未知' : '—'
  }
  if (k === 'duration') {
    return `${Math.round(value)} ms`
  }
  if (k === 'calls') {
    return value.toLocaleString()
  }
  return `≈${Math.round(value).toLocaleString()}${e.measured < e.calls ? '*' : ''}`
}
export function IntegrationUsage({
  items,
  skill,
  today,
  period,
  scope,
  span,
  restrict,
  targets
}: {
  skill: boolean
  items: Usage[]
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
      tokens = 0,
      failures = 0
    for (const item of items) {
      const bucket = item.history?.[date]
      if (bucket) {
        calls += bucket.calls
        duration += bucket.duration
        tokens += bucket.estimatedTokens ?? 0
        failures += bucket.failures
      }
    }
    return { date, calls, duration, failures, tokens }
  })
  const count = days.reduce((n, v) => n + v.calls, 0)
  const duration = days.reduce((n, v) => n + v.duration, 0)
  const measured = items.reduce((n, e) => n + e.measured, 0)
  const tokens = items.reduce((n, e) => n + e.tokens, 0)
  const metrics = [
    {
      label: skill ? '加载次数' : '调用次数',
      value: count.toLocaleString(),
      series: days.map((v) => v.calls)
    },
    {
      label: '估算 Token',
      value: measured
        ? `≈${tokens.toLocaleString()}${measured < count ? '*' : ''}`
        : count
          ? '未知'
          : '—',
      series: days.map((v) => v.tokens)
    },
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
      <div className="mt-4 grid grid-cols-2 @xl:grid-cols-4 divide-x divide-border rounded-xl border border-border bg-muted/30 py-3">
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
      <p className="mt-2 mb-4 text-muted-foreground">
        使用 o200k_base 估算{skill ? '技能加载文本' : '工具参数和返回文本'}的 Token
        数，实际用量以服务商账单为准。
        {measured < count && (measured ? `* 仅统计有数据的 ${measured} 次。` : '历史用量未知。')}
      </p>
    </>
  )
}

export function MetricHeaders({
  skill,
  order,
  desc,
  onSort
}: {
  skill: boolean
  order: Metric
  desc: boolean
  onSort: (key: Metric) => void
}) {
  const metrics = metricsFor(skill)
  return (
    <>
      {' '}
      {metrics.map(([k, label]) => (
        <Button
          key={k}
          size="xs"
          variant="ghost"
          className="px-0"
          onClick={() => {
            onSort(k)
          }}
        >
          {label}
          {order === k && (desc ? ' ↓' : ' ↑')}
        </Button>
      ))}
    </>
  )
}
export function MetricValues({ entry: e }: { entry: Usage }) {
  const metrics = metricsFor(e.kind === 'skill')
  return (
    <>
      {' '}
      {metrics.map(([k]) => (
        <span key={k} className="text-center tabular-nums">
          {metricValue(e, k)}
        </span>
      ))}
    </>
  )
}

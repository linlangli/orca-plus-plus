import { useContext, useEffect, useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sourceOf, type TokenRecord } from '../../protocol/profiles'
import { AccountData } from './account-data'
import { accountName } from './account-name'
import { iconOf, profileIcons } from './profile-icons'

const hour = 3600000
const periods = ['近 5 小时', '今天', '近 7 天', '近 30 天']
const number = new Intl.NumberFormat('zh-CN')
const clock = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})
function date(at: number) {
  const d = new Date(at)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
function bins(now: number, period: number) {
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  const start = period === 0 ? now - 5 * hour : midnight
  if (period < 2) {
    const stride = period ? 2 * hour : hour
    return Array.from({ length: period ? Math.ceil((now - start + 1) / stride) : 5 }, (_, i) => {
      const at = start + i * stride
      return {
        at,
        label: clock.format(at),
        range: `${clock.format(at)}–${clock.format(Math.min(now, at + stride))}`
      }
    })
  }
  const week = period === 2
  return Array.from({ length: week ? 7 : 6 }, (_, i) => {
    const day = new Date(midnight)
    const at = day.setDate(day.getDate() - (week ? 6 - i : 29 - 5 * i))
    const label = date(at)
    return { at, label, range: week ? label : `${label}–${date(day.setDate(day.getDate() + 4))}` }
  })
}
function sum(rows: TokenRecord[]) {
  let input = 0,
    output = 0
  for (const row of rows) {
    input += row.input
    output += row.output
  }
  return { input, output, total: input + output }
}
function Split({ input, output }: { input: number; output: number }) {
  return (
    <div className="mt-1 flex gap-4 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <i className="size-2 rounded-full bg-theme-accent" />
        输入 <b className="font-medium text-foreground">{number.format(input)}</b>
      </span>
      <span className="flex items-center gap-1.5">
        <i className="size-2 rounded-full bg-status-success" />
        输出 <b className="font-medium text-foreground">{number.format(output)}</b>
      </span>
    </div>
  )
}
function Breakdown({ rows }: { rows: TokenRecord[] }) {
  const [by, setBy] = useState<'profile' | 'model' | 'project'>('model')
  const data = useContext(AccountData)
  const groups = Array.from(
    Map.groupBy(rows, (r) => r[by] ?? '独立聊天'),
    ([name, list]) => ({
      name:
        by === 'profile' ? (data?.profiles.find((p) => p.id === name)?.name ?? '已删除账户') : name,
      ...sum(list),
      key: name
    })
  ).sort((a, b) => b.total - a.total)
  const total = sum(rows).total
  return (
    <section className="my-3">
      <div className="mb-2 flex gap-1">
        {(['model', 'project', 'profile'] as const).map((key, i) => (
          <Button
            key={key}
            size="sm"
            variant={key === by ? 'secondary' : 'ghost'}
            onClick={() => setBy(key)}
          >
            {['模型', '项目', '账户'][i]}
          </Button>
        ))}
      </div>
      <div className="max-h-36 overflow-auto">
        {groups.map((g) => (
          <div key={g.key} className="mb-2">
            <div className="flex justify-between gap-2">
              <span className="truncate">{g.name}</span>
              <span>
                {number.format(g.total)} · {Math.round((g.total / total) * 100)}%
              </span>
            </div>
            <div className="mt-1 h-1 rounded-full bg-foreground/10">
              <div
                className="h-full rounded-full bg-theme-accent"
                style={{ width: `${(g.total / total) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
export function Consumption({ close }: { close: () => void }) {
  const data = useContext(AccountData)
  const [history, setHistory] = useState<{ rows: TokenRecord[]; now: number }>()
  const [failed, fail] = useState(false)
  const [account, setAccount] = useState('')
  const [period, setPeriod] = useState(1)
  const [bucket, select] = useState(-1)
  const [full, expand] = useState(false)
  const [limit, show] = useState(30)
  const [retry, reload] = useState(0)
  useEffect(() => {
    let active = true
    async function update() {
      try {
        const rows = await window.nexus.tokenHistory()
        if (active) {
          setHistory({ rows, now: Date.now() })
          fail(false)
        }
      } catch {
        if (active) {
          fail(true)
        }
      }
    }
    void update()
    const timer = setInterval(() => {
      if (!document.hidden) {
        void update()
      }
    }, 30000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [retry])
  const profile = (id: string) => data?.profiles.find((p) => p.id === id)
  const name = (id: string) => {
    const p = profile(id)
    return p ? accountName(p, data?.accounts[sourceOf(id)]) : '已删除账户'
  }
  const all = history?.rows ?? []
  const now = history?.now ?? 0
  const times = bins(now, period)
  const filtered = all
    .slice(0, 2000)
    .filter((r) => (!account || account === r.profile) && r.at >= times[0].at)
  const bars = times.map(({ at, ...rest }, i) => {
    const items = filtered.filter((r) => r.at >= at && r.at < (times[i + 1]?.at ?? Infinity))
    return { ...rest, items, ...sum(items) }
  })
  const peak = Math.max(1, ...bars.map((b) => b.total))
  const rows = bars[bucket]?.items ?? filtered
  const totals = sum(rows)
  function reset() {
    select(-1)
    show(30)
  }
  return (
    <section aria-label="消费详情" className="text-xs font-normal tabular-nums">
      <header className="flex items-center gap-1.5">
        <strong className="mr-auto text-sm font-semibold">{full ? '用量分析' : '消费详情'}</strong>
        <label className="relative flex max-w-[55%] items-center gap-1 rounded-md px-2 py-1 hover:bg-accent focus-within:bg-accent">
          <span className="truncate">{account ? name(account) : '全部账户'}</span>
          <ChevronDown className="size-3.5" />
          <select
            aria-label="筛选账户"
            className="absolute inset-0 w-full cursor-pointer opacity-0"
            value={account}
            onChange={(e) => {
              setAccount(e.target.value)
              reset()
            }}
          >
            <option value="">全部账户</option>
            {Array.from(
              new Set([...(data?.profiles.map((p) => p.id) ?? []), ...all.map((r) => r.profile)])
            ).map((id) => (
              <option key={id} value={id}>
                {name(id)}
              </option>
            ))}
          </select>
        </label>
        <Button size="icon-sm" variant="ghost" aria-label="关闭消费详情" onClick={close}>
          <X />
        </Button>
      </header>
      <div className="my-3 flex rounded-lg bg-foreground/5 p-0.5">
        {periods.slice(0, full ? 4 : 3).map((label, i) => (
          <Button
            className="h-7 flex-1 px-1 text-xs aria-pressed:bg-foreground/10"
            size="sm"
            variant="ghost"
            key={label}
            aria-pressed={period === i}
            onClick={() => {
              setPeriod(i)
              reset()
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {failed && (
        <Button variant="ghost" size="sm" onClick={() => reload(retry + 1)}>
          用量读取失败，点击重试
        </Button>
      )}
      {!history && !failed && <p role="status">正在读取用量…</p>}
      {history && (
        <>
          {all.length > 2000 && <p>仅统计最近 2,000 笔记录</p>}
          {filtered.length ? (
            <>
              <div className="flex items-baseline gap-1.5 text-muted-foreground">
                <strong className="text-2xl font-semibold tracking-tight text-foreground">
                  {number.format(totals.total)}
                </strong>{' '}
                Tokens
                <span className="ml-auto">
                  {bars[bucket] ? (
                    <Button size="sm" variant="ghost" aria-label="清除时段筛选" onClick={reset}>
                      {bars[bucket].range}
                      <X />
                    </Button>
                  ) : (
                    `${rows.length} 笔`
                  )}
                </span>
              </div>
              <Split {...totals} />
              <div className="my-3 flex">
                {bars.map((b, i) => {
                  const tip = `${b.range} · ${number.format(b.total)} Tokens`
                  return (
                    <button
                      key={b.label}
                      title={tip}
                      aria-label={tip}
                      aria-pressed={i === bucket}
                      disabled={!b.total}
                      className="flex h-22 min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md pb-1 text-2xs text-muted-foreground enabled:hover:bg-accent aria-pressed:bg-accent"
                      onClick={() => {
                        select(i === bucket ? -1 : i)
                        show(30)
                      }}
                    >
                      <span
                        className="flex w-3/5 max-w-8 items-end overflow-hidden rounded-t-sm bg-status-success"
                        style={{
                          opacity: bucket >= 0 && bucket !== i ? 0.35 : 1,
                          height: b.total ? Math.max(4, (b.total / peak) * 58) : 0
                        }}
                      >
                        <span
                          className="w-full bg-theme-accent"
                          style={{ height: `${(b.input / (b.total || 1)) * 100}%` }}
                        />
                      </span>
                      {period === 1 ? b.label.slice(0, 2) : b.label}
                    </button>
                  )
                })}
              </div>
              {full && <Breakdown rows={rows} />}
              <div className="mb-1 flex justify-between pr-5 text-muted-foreground">
                <span>消费记录</span>Tokens
              </div>
              <div className="scrollbar-sleek -mx-1.5 max-h-48 overflow-y-auto overscroll-contain">
                {rows.slice(0, limit).map((r) => {
                  const Icon = profileIcons[iconOf(profile(r.profile))].Icon
                  return (
                    <details className="group" key={r.runId}>
                      <summary className="grid h-12 cursor-pointer list-none grid-cols-[24px_minmax(0,1fr)_auto_auto_14px] items-center gap-2 rounded-lg px-1.5 hover:bg-accent">
                        <span className="grid size-6 place-items-center rounded-md bg-foreground/5">
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0">
                          <b
                            className="block truncate text-settings-detail font-medium"
                            title={r.model}
                          >
                            {r.model}
                          </b>
                          <span className="block truncate text-2xs text-muted-foreground">
                            {name(r.profile)} · {r.project ?? '独立聊天'}
                          </span>
                        </span>
                        <time
                          className="text-2xs text-muted-foreground"
                          title={new Date(r.at).toLocaleString()}
                        >
                          {date(r.at) !== date(now) ? `${date(r.at)} ` : ''}
                          {clock.format(r.at)}
                        </time>
                        <b className="min-w-12 text-right font-medium">
                          {number.format(r.input + r.output)}
                        </b>
                        <ChevronRight className="size-3.5 text-muted-foreground group-open:rotate-90" />
                      </summary>
                      <div className="pb-3 pl-10">
                        <div className="break-words">
                          {r.title} · {r.agent}
                        </div>
                        <Split {...r} />
                      </div>
                    </details>
                  )
                })}
                {rows.length > limit && (
                  <Button variant="ghost" size="sm" onClick={() => show(limit + 30)}>
                    加载更多
                  </Button>
                )}
              </div>
            </>
          ) : (
            <p className="py-6 text-center text-muted-foreground">这段时间暂无用量记录</p>
          )}
          <p className="mt-2 text-center text-2xs text-muted-foreground">
            仅统计本机执行器回报的 Token，含缓存输入
          </p>
          <Button
            className="mt-1 w-full text-xs"
            size="sm"
            variant="ghost"
            onClick={() => {
              expand(!full)
              if (full && period === 3) {
                setPeriod(1)
                reset()
              }
            }}
          >
            {full ? '返回消费详情' : '查看完整用量分析'}
            <ArrowUpRight />
          </Button>
        </>
      )}
    </section>
  )
}

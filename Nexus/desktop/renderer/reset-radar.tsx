import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  radarSources,
  tiboProfile,
  type RadarItem,
  type RadarResult,
  type RadarSnapshot
} from '../../protocol/reset-radar'

const day = 86400000
const midnight = (at: number) => Math.floor((at + 8 * 3600000) / day) * day - 8 * 3600000
const stamp = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})
const compact = (at: number) => stamp.format(at)
const localDate = (at: number) => new Date(at + 8 * 3600000)
function Link({ url, label }: { url: string; label: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-6 gap-0.5 px-1 text-xs text-muted-foreground"
      title={url}
      onClick={() => void window.nexus.openRadarLink(url).catch(() => setFailed(true))}
    >
      {failed ? '打开失败' : label}
      <ArrowUpRight className="size-3" />
    </Button>
  )
}

function ResetPost({ item, plan = false }: { item: RadarItem; plan?: boolean }) {
  return (
    <article className="min-w-0 rounded-lg bg-foreground/5 px-3 py-1.5">
      <div className="flex items-center gap-2 text-muted-foreground">
        <time>{compact(item.at)}</time>
        <span
          className={
            plan
              ? 'text-theme-accent'
              : item.banked
                ? 'text-status-warning-foreground'
                : 'text-status-success'
          }
        >
          {plan ? '预告 · ' : item.observed ? '观察 · ' : ''}
          {item.banked ? '重置卡' : '活动重置'}
        </span>
        <span className="ml-auto">{item.url && <Link url={item.url} label="X 原帖" />}</span>
      </div>
      <p className="max-h-24 overflow-y-auto leading-5 break-words">{item.text}</p>
    </article>
  )
}
function Stats({ items }: { items: RadarItem[] }) {
  const resets = items.filter((e) => !e.banked)
  const gaps = resets.slice(1).map((item, i) => (resets[i].at - item.at) / day)
  const days = (n: number) => (gaps.length ? `${n.toFixed(1)} 天` : '—')
  return (
    <div
      className="my-2 flex flex-wrap justify-between gap-1 rounded-lg bg-foreground/5 px-2.5 py-2 text-muted-foreground"
      title="按活动重置公告或首次观察时间统计间隔，不含重置卡"
    >
      <span>
        活动重置 <b className="text-foreground">{resets.length} 次</b>
      </span>
      <span>
        重置卡 <b className="text-foreground">{items.length - resets.length} 次</b>
      </span>
      <span>
        平均间隔{' '}
        <b className="text-foreground">{days(gaps.reduce((a, b) => a + b, 0) / gaps.length)}</b>
      </span>
      <span>
        最长 <b className="text-foreground">{days(Math.max(...gaps))}</b>
      </span>
    </div>
  )
}
type OverviewProps = { snapshot: RadarSnapshot; stale: boolean; now: number }
function Calendar({ snapshot, stale, now }: OverviewProps) {
  const [feed, setFeed] = useState(false)
  const [picked, pick] = useState<number>()

  const { history, scheduled: plan } = snapshot
  const deadline = plan?.deadline
  const upcoming = deadline && !stale && deadline > now ? midnight(deadline) : undefined
  const events = plan ? [plan, ...history] : history
  const selected = picked ?? midnight(events[0]?.at ?? now)
  const cursor = localDate(selected)
  const year = cursor.getUTCFullYear(),
    month = cursor.getUTCMonth()
  const start = (offset: number) => Date.UTC(year, month + offset, 1) - 8 * 3600000
  const first = start(0)
  const offset = (localDate(first).getUTCDay() + 6) % 7
  const posts = events.filter((e) => midnight(e.at) === selected)
  const renderPost = (e: RadarItem) => <ResetPost key={e.id} item={e} plan={e === plan} />
  return (
    <>
      <div className="my-1 flex items-center gap-1">
        {['重置日历', '消息动态'].map((name, i) => (
          <Button
            key={name}
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs aria-pressed:bg-foreground/10"
            aria-pressed={feed === !!i}
            onClick={() => setFeed(!!i)}
          >
            {name}
          </Button>
        ))}
        {feed ? (
          <span className="ml-auto text-muted-foreground">按公告时间 · 北京时间</span>
        ) : (
          <div className="ml-auto flex items-center gap-1">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="上个月"
              disabled={first <= (history.at(-1)?.at ?? now)}
              onClick={() => pick(first - day)}
            >
              <ChevronLeft />
            </Button>
            <span>
              {year} 年 {month + 1} 月
            </span>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="下个月"
              disabled={start(1) > Math.max(now, upcoming ?? 0)}
              onClick={() => pick(start(1))}
            >
              <ChevronRight />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-1.5 text-xs"
              onClick={() => pick(midnight(now))}
            >
              今天
            </Button>
          </div>
        )}
      </div>
      {feed ? (
        <div className="grid max-h-80 gap-2 overflow-y-auto">{events.map(renderPost)}</div>
      ) : (
        <>
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {[...'一二三四五六日'].map((s) => (
              <span className="py-1 text-muted-foreground" key={s}>
                {s}
              </span>
            ))}
            {Array.from({ length: (start(1) - first) / day }, (_, i) => {
              const at = first + i * day
              const items = history.filter((e) => midnight(e.at) === at)
              const forecast = upcoming === at
              const announcement = plan && midnight(plan.at) === at
              return (
                <button
                  key={at}
                  type="button"
                  style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
                  aria-label={`${month + 1} 月 ${i + 1} 日`}
                  aria-pressed={selected === at}
                  className={`flex h-[clamp(30px,4.1vh,38px)] flex-col items-center justify-center gap-1 rounded-md hover:bg-accent aria-pressed:bg-theme-accent/15 ${at === midnight(now) ? 'font-semibold text-theme-accent' : 'text-foreground'}`}
                  onClick={() => pick(at)}
                >
                  {i + 1}
                  <span className="flex h-1.5 gap-1">
                    {items.some((e) => !e.banked) && (
                      <i className="size-1.5 rounded-full bg-status-success" />
                    )}
                    {items.some((e) => e.banked) && (
                      <i className="size-1.5 rounded-sm bg-status-warning-foreground" />
                    )}
                    {announcement && <i className="size-1.5 rounded-full bg-theme-accent" />}
                    {forecast && <i className="size-1.5 rounded-full border border-theme-accent" />}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="my-2 flex items-center gap-2 text-muted-foreground">
            <span>
              <span className="text-status-success">●</span> 活动重置
            </span>
            <span>
              <span className="text-status-warning-foreground">■</span> 重置卡
            </span>
            <span>
              <span className="text-theme-accent">●</span> 预告
            </span>
            <span>
              <span className="text-theme-accent">○</span> 参考截止
            </span>
            <span className="ml-auto">北京时间</span>
          </div>
          <div className="grid max-h-40 min-h-14 gap-1 overflow-y-auto">
            {selected === upcoming && plan && deadline && <Estimate deadline={deadline} />}
            {posts.map(renderPost)}
            {!posts.length && selected !== upcoming && (
              <p className="self-center text-center text-muted-foreground">当日暂无活动消息</p>
            )}
          </div>
        </>
      )}
    </>
  )
}

function Estimate({ deadline }: { deadline: number }) {
  return (
    <div className="flex items-center justify-end gap-1.5 text-muted-foreground">
      预计 {compact(deadline)} 前
      <span
        title="社区推算的参考截止时间，尚未得到发帖人确认"
        className="rounded-md bg-foreground/10 px-1.5 py-0.5"
      >
        社区推测
      </span>
    </div>
  )
}

function announcementDay(plan: NonNullable<RadarSnapshot['scheduled']>, now: number) {
  if (!plan.url || plan.observed) {
    return undefined
  }
  const text = (plan.original ?? plan.text).replace(/^(?:@\w+\s+)+/, '').trim()
  const match =
    /^(?:we(?: will|’ll|'ll) reset(?: again)? (tomorrow|today)|我们(明天|今天)会(?:再次)?重置)[.!。！]*$/i.exec(
      text
    )
  if (!match) {
    return undefined
  }
  const tomorrow = /^(tomorrow|明天)$/i.test(match[1] ?? match[2])
  const announced = midnight(plan.at) + (tomorrow ? day : 0)
  const remaining = announced - midnight(now)
  if (remaining < 0) {
    return '等待确认'
  }
  return remaining === day ? '明天' : '今天'
}

function Overview({ snapshot, stale, now }: OverviewProps) {
  const latest = snapshot.history.find((e) => !e.banked)
  const plan = snapshot.scheduled

  const watch = snapshot.watch && snapshot.watch.expires > now ? snapshot.watch : undefined
  const past = plan?.deadline && plan.deadline <= now
  const announced = plan && announcementDay(plan, now)
  const waiting = past || announced === '等待确认'
  const label = stale
    ? '待同步'
    : waiting
      ? '等待确认'
      : plan
        ? (announced ?? '已有预告')
        : watch
          ? '观察中'
          : '暂无预告'
  const confidence = stale || waiting ? '' : announced ? '高' : plan ? '中' : watch ? '低' : ''
  return (
    <>
      <div className="mt-3 flex items-center justify-between gap-2 text-muted-foreground">
        <div>
          上次活动重置
          <strong className="mt-1 block text-sm text-foreground">
            {latest ? compact(latest.at) : '暂无记录'}
          </strong>
        </div>
        <div className="text-right">
          下次{plan?.banked ? '重置卡' : '活动重置'}{' '}
          {confidence && (
            <span
              title={
                announced
                  ? 'Tibo 明确预告了活动，日期按发帖时的北京时间换算。置信度仅指活动会发生。'
                  : plan
                    ? '社区收录的活动预告，未独立核实时间'
                    : '仅有社区观察，尚无活动公告'
              }
              className="rounded-md bg-theme-accent/10 px-1.5 py-0.5 text-theme-accent"
            >
              {confidence}置信度
            </span>
          )}
          <strong className="mt-1 block text-xl text-theme-accent">{label}</strong>
        </div>
      </div>
      <div className="mt-1 text-right text-muted-foreground">
        {stale ? (
          '同步失败，显示本地历史，稍后自动重试。'
        ) : waiting ? (
          '预告时间已过，尚未收到完成消息。'
        ) : plan?.deadline ? (
          <Estimate deadline={plan.deadline} />
        ) : plan ? (
          '具体时间待确认'
        ) : watch ? (
          `社区预测${watch.chance != null ? `概率 ${watch.chance}%` : ''} · 非活动公告`
        ) : (
          '等待 Tibo 发布新消息。'
        )}
      </div>
      <Stats items={snapshot.history} />
      <Calendar now={now} snapshot={snapshot} stale={stale} />
    </>
  )
}

export function ResetRadarPanel({ close, back }: { close: () => void; back: () => void }) {
  const [result, setResult] = useState<RadarResult>()
  const [failed, fail] = useState(false)
  const [refresh, reload] = useState(0)
  const [now, setNow] = useState(Date.now)
  const [loading, load] = useState(true)
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    async function update(force = false) {
      try {
        const value = await window.nexus.resetRadar(force)
        if (alive) {
          setResult(value)
          fail(false)
        }
      } catch {
        if (alive) {
          fail(true)
        }
      } finally {
        if (alive) {
          setNow(Date.now())
          load(false)
          timer = setTimeout(() => void update(), 30000)
        }
      }
    }
    void update(refresh > 0)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [refresh])
  const snapshot = result?.snapshot
  return (
    <section aria-label="Codex 重置雷达" className="reset-radar text-xs font-normal tabular-nums">
      <header className="flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" aria-label="返回消费详情" onClick={back}>
          <ArrowLeft />
        </Button>
        <strong className="mr-auto text-sm font-semibold">Codex 重置雷达</strong>
        <Link label="Tibo · @thsottiaux" url={tiboProfile} />
        <Button variant="ghost" size="icon-sm" aria-label="关闭重置雷达" onClick={close}>
          <X />
        </Button>
      </header>
      {snapshot ? (
        <Overview now={now} snapshot={snapshot} stale={failed || !!result?.stale} />
      ) : (
        <p className="py-8 text-center text-muted-foreground" role="status">
          {loading ? '正在同步活动消息…' : '暂时无法获取活动消息，请稍后重试'}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1 text-muted-foreground">
        {snapshot?.source !== radarSources[1] && <Link url={radarSources[0]} label="Tibo.cc" />}
        <Link url={radarSources[1]} label="Codex Resets" />
        <span className="ml-auto" role="status">
          {loading ? '同步中…' : snapshot ? `${compact(snapshot.updated)} 更新` : ''}
        </span>
        <Button
          disabled={loading}
          size="icon-sm"
          variant="ghost"
          aria-label="刷新重置消息"
          onClick={() => {
            load(true)
            reload((n) => n + 1)
          }}
        >
          <RefreshCw className={loading ? 'animate-spin' : ''} />
        </Button>
      </div>
      <p className="text-2xs text-muted-foreground">
        社区数据与预测，非官方承诺，可能延迟或有误。到账以个人账户为准。
      </p>
    </section>
  )
}

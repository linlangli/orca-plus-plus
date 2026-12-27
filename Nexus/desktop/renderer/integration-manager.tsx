import { ImportOrca, ImportReport } from './orca-integration-import'
import { useState, useEffect, useRef } from 'react'
import { Cable, Layers, Plus, X, ChevronRight, Search, ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import type { Integration } from '../../protocol/integrations'
import { useIntegrations } from './tool-selection'
import { AddIntegration, IntegrationDetail } from './integration-form'
import { IntegrationUsage, usageForPeriod } from './integration-usage'
type Kind = Integration['kind']
const categories = [
  { id: 'skill', name: 'Skill', Icon: Layers },
  { id: 'mcp', name: 'MCP', Icon: Cable }
] as const
export function IntegrationManager({ initial, close }: { initial: Kind; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState(initial)
  const [selected, select] = useState<string>()
  const [query, search] = useState('')
  const [filter, setFilter] = useState(0)
  const [order, sort] = useState<'calls' | 'duration'>('calls')
  const [desc, reverse] = useState(true)
  const data = useIntegrations()
  const { view, pending, error, run, fail } = data
  useEffect(() => {
    const el = dialog.current
    el?.showModal()
    return () => el?.close()
  }, [])
  const skill = kind === 'skill'
  const [today] = useState(() => Math.floor(Date.now() / 86400000))
  const [period, span] = useState(30)
  const [scope, restrict] = useState('')
  const all = usageForPeriod(
    view.items.filter((e) => e.kind === kind && (!scope || e.scope === scope)),
    period,
    today
  )
  const current = all.find((e) => e.id === selected)
  const average = (e: Integration) => (e.calls ? e.duration / e.calls : 0)
  const score = (e: Integration) => (order === 'calls' ? e.calls : average(e))
  const list = all
    .filter(
      (e) =>
        (!filter || e.enabled === (filter === 1)) &&
        [e.name, e.source, ...e.tools.map((t) => t.name)]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase())
    )
    .sort((a, b) => (score(a) - score(b)) * (desc ? -1 : 1))
  function choose(id?: string) {
    select(id)
    fail('')
  }
  const add = skill ? '导入 Skill' : '添加服务器'
  const columns = 'grid grid-cols-[minmax(0,1fr)_4rem_5rem_4rem_1rem] items-center gap-2 px-3'
  return (
    <dialog
      ref={dialog}
      aria-label="Skill 和 MCP 管理"
      onCancel={(e) => {
        e.preventDefault()
        if (!pending) {
          if (selected) {
            choose()
          } else {
            close()
          }
        }
      }}
      className="m-auto w-full max-w-4xl overflow-hidden rounded-2xl bg-popover text-xs text-popover-foreground shadow-floating backdrop:bg-black/50"
    >
      <div className="flex h-[min(680px,88vh)] flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          {categories.map(({ id, name, Icon }) => (
            <Button
              key={id}
              size="sm"
              variant={kind === id ? 'secondary' : 'ghost'}
              disabled={pending}
              aria-pressed={kind === id}
              onClick={() => {
                setKind(id)
                search('')
                setFilter(0)
                restrict('')
                choose()
              }}
            >
              <Icon />
              {name} 管理
            </Button>
          ))}
          <div className="ml-auto">
            {selected !== 'add' && <ImportOrca pending={pending} run={run} />}
          </div>
          <Button
            disabled={pending}
            variant="ghost"
            size="icon-sm"
            aria-label="关闭"
            onClick={close}
          >
            <X />
          </Button>
        </header>
        <ImportReport report={view.report} />
        {error && (
          <p className="px-5 pt-3 text-destructive" role="alert">
            {error}
          </p>
        )}
        {selected === 'add' ? (
          <div className="overflow-auto px-5">
            <AddIntegration
              kind={kind}
              data={data}
              done={(id) => {
                choose(id)
                search('')
                setFilter(0)
                restrict('')
              }}
            />
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <section
              className={`min-w-0 flex-1 overflow-auto p-5 ${current ? 'hidden md:block' : ''}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold">{skill ? '已安装的技能' : 'MCP 服务器'}</h2>
                <Button
                  className="ml-auto"
                  size="sm"
                  disabled={pending}
                  onClick={() => choose('add')}
                >
                  <Plus />
                  {add}
                </Button>
              </div>
              <IntegrationUsage
                items={all}
                today={today}
                period={period}
                span={span}
                scope={scope}
                restrict={(id) => {
                  restrict(id)
                  choose()
                }}
                targets={view.targets}
              />
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <label className="relative min-w-32 flex-1">
                  <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
                  <Input
                    className="h-8 pl-8 text-xs"
                    value={query}
                    placeholder={skill ? '搜索技能或来源' : '搜索服务器或工具'}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                {['全部', '已启用', '已停用'].map((v, i) => (
                  <Button
                    size="xs"
                    variant={filter === i ? 'secondary' : 'ghost'}
                    key={v}
                    onClick={() => setFilter(i)}
                  >
                    {v}
                  </Button>
                ))}
              </div>
              <div className="overflow-x-auto">
                <div className="min-w-96">
                  <div
                    className={`${columns} border-b border-border bg-muted/40 py-1 text-muted-foreground`}
                  >
                    <span>{skill ? '技能与范围' : '服务器与状态'}</span>
                    {(['calls', 'duration'] as const).map((k) => (
                      <Button
                        key={k}
                        size="xs"
                        variant="ghost"
                        className="px-0"
                        onClick={() => {
                          reverse(k !== order || !desc)
                          sort(k)
                        }}
                      >
                        {k === 'calls' ? '调用' : '平均耗时'}
                        {order === k && (desc ? ' ↓' : ' ↑')}
                      </Button>
                    ))}
                    <span className="text-center">启用</span>
                  </div>
                  {list.map((e) => (
                    <div
                      key={e.id}
                      className={`${columns} border-b border-border py-3 hover:bg-accent ${
                        current === e ? 'bg-accent' : ''
                      }`}
                    >
                      <Button
                        variant="ghost"
                        className="h-auto min-w-0 justify-start px-0 text-left"
                        onClick={() => choose(e.id)}
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted">
                          {skill ? <Layers /> : <Cable />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate">
                            {skill ? '/' : ''}
                            {e.name}
                          </span>
                          <span className="block truncate text-xs font-normal text-muted-foreground">
                            {!skill && `${e.description} · ${e.tools.length} 个工具 · `}
                            {e.scope === 'global'
                              ? '全局'
                              : view.targets.find((t) => t.id === e.scope)?.name || '原范围不可用'}
                            {e.failed && ' · 最近调用失败'}
                          </span>
                        </span>
                      </Button>
                      <span className="text-center tabular-nums">{e.calls}</span>
                      <span className="text-center text-muted-foreground tabular-nums">
                        {e.calls ? `${Math.round(average(e))} ms` : '—'}
                      </span>
                      <Switch
                        className="mx-auto"
                        aria-label={`启用 ${e.name}`}
                        checked={e.enabled}
                        disabled={pending}
                        onCheckedChange={(enabled) =>
                          void run({ kind: 'configure', id: e.id, enabled })
                        }
                      />
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`配置 ${e.name}`}
                        onClick={() => choose(e.id)}
                      >
                        <ChevronRight />
                      </Button>
                    </div>
                  ))}
                  {!list.length && (
                    <div className="flex flex-col items-center gap-3 py-16 text-muted-foreground">
                      {skill ? <Layers className="size-7" /> : <Cable className="size-7" />}
                      {pending
                        ? '正在读取…'
                        : all.length
                          ? '没有匹配的结果'
                          : skill
                            ? '从本地目录或 Git 仓库导入首个技能'
                            : '连接 HTTP 或 stdio 服务器，按工具设置权限'}
                    </div>
                  )}
                </div>
              </div>
              <p className="mt-4 text-2xs text-muted-foreground">
                {skill ? '耗时仅统计指令加载。' : '耗时包含连接时间。'}执行器未单独报告工具 Token
                用量。
              </p>
            </section>
            {current && (
              <aside className="w-full min-w-0 overflow-y-auto border-l border-border p-5 md:w-80">
                <div className="mb-4 flex items-center gap-2">
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="返回列表"
                    onClick={() => choose()}
                  >
                    <ArrowLeft />
                  </Button>
                  <h3 className="truncate text-sm font-semibold">{current.name}</h3>
                </div>
                <IntegrationDetail
                  key={current.id}
                  entry={current}
                  data={data}
                  close={() => choose()}
                />
              </aside>
            )}
          </div>
        )}
      </div>
    </dialog>
  )
}

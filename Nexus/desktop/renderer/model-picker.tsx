import { accountName } from './account-name'
import { modelTitle, ModelLabel } from './model-label'
import { PickerAccounts } from './picker-accounts'
import { engine, sourceOf, relayAgent } from '../../protocol/profiles'
import { Input } from '@/components/ui/input'
import { AccountData } from './account-data'
import { useEffectEvent, useEffect, useState, useContext } from 'react'
import { ChevronDown, Check, LoaderCircle, RefreshCw, Star, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { effortLabels, type Selection, type RouteState } from '../../protocol/routing'
import { QuotaBadge } from './quota-badge'
import type { Session } from '../../protocol'
import { busy, explain } from './session-state'

export function useRouting(session: Session, local: boolean) {
  const [reload, setReload] = useState(0)
  const [route, setRoute] = useState<RouteState>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const profile = route?.current.profile
  const data = useContext(AccountData)
  const revision = data?.revision
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState<Selection>({ profile: 'default' })
  const syncSelection = useEffectEvent((value: RouteState) => {
    if (!open || !route || !value.profiles.some((p) => p.id === choice.profile)) {
      setChoice(value.current)
    }
  })
  useEffect(() => {
    if (!local) {
      return
    }
    let live = true
    window.nexus.routing(session.id).then(
      (value) => {
        if (live) {
          syncSelection(value)
          setError('')
          setRoute(value)
        }
      },
      (reason) => {
        if (live) {
          setError(explain(reason))
        }
      }
    )
    return () => {
      live = false
    }
  }, [session.id, local, revision, reload])
  const quotas = data?.accounts ?? {}
  const usage = profile ? quotas[sourceOf(profile)] : undefined
  const provider = route?.profiles.find((p) => p.id === profile)?.provider
  async function discover(profile: string) {
    setSaving(true)
    setError('')
    try {
      setRoute(await window.nexus.routing(session.id, undefined, { discover: profile }))
    } catch (reason) {
      setError(explain(reason))
    } finally {
      setSaving(false)
    }
  }
  async function save(choice: Selection, setDefault = false) {
    setSaving(true)
    setError('')
    try {
      const result = await window.nexus.routing(session.id, choice, { setDefault })
      setRoute(result)
      if (setDefault) {
        data?.setPreferred(result.preferred?.profile ?? 'default')
      }
      return true
    } catch (reason) {
      setError(explain(reason))
      return false
    } finally {
      setSaving(false)
    }
  }
  return {
    discover,
    refresh: () => setReload((n) => n + 1),
    route,
    provider,
    agent: engine(provider, route?.current),
    inactive: data?.profiles.find((p) => p.id === profile)?.disabled,
    usage,
    error,
    saving,
    save,
    open,
    setOpen,
    choice,
    setChoice,
    quotas
  }
}
export function ModelPicker({
  session,
  start,
  routing
}: {
  session: Session
  start?: (choice: Selection) => Promise<void>
  routing: ReturnType<typeof useRouting>
}) {
  const { route, error, saving, save, open, setOpen, choice, setChoice, quotas } = routing
  const current = route?.current
  const selected = route?.profiles.find((p) => p.id === choice.profile)
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const options =
    selected?.models.filter((m) => `${m.id} ${modelTitle(m.id)}`.toLowerCase().includes(needle)) ??
    []
  const model = selected?.models.find((m) => m.id === choice.model)
  const data = useContext(AccountData)
  const active = route?.profiles.find((p) => p.id === current?.profile)
  const label = active
    ? accountName(active, routing.usage)
    : current
      ? routing.inactive
        ? '账户已停用'
        : '账户已删除'
      : '正在读取'
  const preferred =
    route?.preferred?.profile === choice.profile &&
    (route.preferred.agent ?? 'auto') === (choice.agent ?? 'auto') &&
    route.preferred.model === choice.model &&
    route.preferred.effort === choice.effort
  const fork =
    (session.hasThread || !!route?.inherited || session.runId !== null) &&
    (choice.profile !== current?.profile ||
      engine(selected?.provider, choice) !== engine(selected?.provider, current))
  const locked = busy(session) || !!session.queue.items.length
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next && !current) {
          routing.refresh()
        }
        if (next && current) {
          setQuery('')
          setChoice(current)
        }
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          aria-label="账户、模型与推理等级"
          title={`${label} · ${modelTitle(current?.model)}`}
          className="max-w-full min-w-0 gap-2 rounded-lg bg-background/60 px-2 text-xs font-normal shadow-none @max-2xs:h-auto @max-2xs:py-1 @max-sm:gap-1.5 @max-sm:px-1.5 @max-sm:text-2xs"
        >
          <ModelLabel
            name={label}
            profile={data?.profiles.find((p) => p.id === current?.profile)}
            model={current?.model}
            effort={current?.effort && effortLabels[current.effort]}
          />
          {saving ? (
            <LoaderCircle className="size-3 animate-spin" />
          ) : (
            <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        collisionPadding={12}
        className="z-50 max-h-[var(--radix-popover-content-available-height)] w-[32rem] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border border-border bg-popover p-0 text-xs shadow-floating"
      >
        <div className="grid grid-cols-[34%_minmax(0,1fr)]">
          <PickerAccounts
            routing={routing}
            select={(next) => {
              setQuery('')
              setChoice(next)
            }}
          />
          <section className="min-w-0 space-y-1 p-2" aria-label="模型">
            <div className="flex h-8 items-center gap-2 pl-2">
              <h3 className="shrink-0 font-medium text-muted-foreground">模型</h3>
              {selected && selected.models.length > 6 && (
                <div className="relative min-w-0 flex-1">
                  <Search className="absolute top-1/2 left-2 size-3 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    aria-label="搜索模型"
                    className="h-7 border-0 bg-foreground/5 pl-7 text-xs shadow-none"
                    placeholder="搜索模型"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
              )}
              {selected?.provider === 'chatgpt' && (
                <Button
                  size="icon-sm"
                  variant="ghost-muted"
                  aria-label="刷新可用模型"
                  title="刷新可用模型"
                  className="ml-auto"
                  disabled={saving || locked}
                  onClick={() => void routing.discover(choice.profile)}
                >
                  <RefreshCw className={saving ? 'size-3.5 animate-spin' : 'size-3.5'} />
                </Button>
              )}
            </div>
            {selected?.provider === 'relay' && (
              <div className="mb-1 flex flex-wrap items-center gap-1" aria-label="执行器">
                {relayAgent.options.map((a) => (
                  <Button
                    size="xs"
                    key={a}
                    variant={(choice.agent ?? 'auto') === a ? 'secondary' : 'ghost'}
                    aria-pressed={(choice.agent ?? 'auto') === a}
                    onClick={() =>
                      setChoice({ ...choice, agent: a, effort: undefined, fullAccess: false })
                    }
                  >
                    {a === 'auto' ? '自动' : engine('relay', { agent: a })}
                  </Button>
                ))}
              </div>
            )}
            {needle && !options.length && (
              <p className="p-2 text-muted-foreground">没有匹配的模型</p>
            )}
            <div className="max-h-64 space-y-0.5 overflow-y-auto">
              {((selected?.provider === 'chatgpt' || selected?.provider === 'antigravity') &&
              !needle
                ? [undefined, ...options]
                : options
              ).map((m) => (
                <Button
                  key={m?.id ?? 'auto'}
                  variant="ghost"
                  size="sm"
                  aria-pressed={m?.id === choice.model}
                  className="w-full justify-start px-2 font-normal aria-pressed:bg-foreground/10 aria-pressed:font-medium"
                  onClick={() =>
                    setChoice({
                      ...choice,
                      model: m?.id,
                      agent: selected?.provider === 'relay' ? (choice.agent ?? 'auto') : undefined,
                      effort:
                        choice.effort && m?.levels.includes(choice.effort)
                          ? choice.effort
                          : undefined
                    })
                  }
                >
                  <span className="truncate" title={m?.id}>
                    {modelTitle(m?.id)}
                  </span>
                  {m?.id === choice.model && <Check className="ml-auto size-3.5" />}
                </Button>
              ))}
            </div>
            {selected?.provider === 'relay' && engine('relay', choice) === 'Gemini CLI' && (
              <p className="px-2 pt-1 text-muted-foreground">
                Gemini CLI 仅支持文字对话，需要 Gemini 接口。
              </p>
            )}
            {model &&
              model.levels.length > 0 &&
              (selected?.provider !== 'relay' || !choice.agent || choice.agent === 'auto') && (
                <div className="flex flex-wrap items-center gap-0.5 pt-2">
                  {[undefined, ...model.levels].map((e) => (
                    <Button
                      key={e ?? 'auto'}
                      size="sm"
                      aria-pressed={e === choice.effort}
                      className="h-7 px-2 text-xs aria-pressed:bg-foreground/10"
                      variant={e === choice.effort ? 'secondary' : 'ghost'}
                      onClick={() => setChoice({ ...choice, effort: e })}
                    >
                      {e ? effortLabels[e] : '默认'}
                    </Button>
                  ))}
                </div>
              )}
          </section>
        </div>
        {fork && <p className="px-3 py-1.5 text-muted-foreground">将新建会话，原会话和草稿保留</p>}
        {error && (
          <p role="alert" className="p-2 text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2">
          <Button
            size="xs"
            variant="ghost-muted"
            aria-pressed={preferred}
            disabled={
              saving ||
              locked ||
              !selected ||
              quotas[sourceOf(choice.profile)]?.status === 'signedOut'
            }
            onClick={() => void save(choice, true)}
          >
            <Star className={preferred ? 'size-3.5 fill-current' : 'size-3.5'} />
            {preferred ? '新会话默认' : '设为默认'}
          </Button>
          {quotas[sourceOf(choice.profile)]?.status !== 'external' && (
            <QuotaBadge compact usage={quotas[sourceOf(choice.profile)]} />
          )}
          {!locked && (
            <span className="ml-auto text-2xs text-muted-foreground">
              {engine(selected?.provider, choice)}
            </span>
          )}
          {locked && <span className="text-muted-foreground">任务结束后可切换</span>}
          <Button
            size="sm"
            disabled={
              (fork && !start) ||
              !selected ||
              (selected.provider !== 'chatgpt' && selected.provider !== 'antigravity' && !model) ||
              saving ||
              locked ||
              quotas[sourceOf(choice.profile)]?.status === 'signedOut'
            }
            onClick={async () => {
              if (fork) {
                setOpen(false)
                await start?.(choice)
              } else if (await save(choice)) {
                setOpen(false)
              }
            }}
          >
            {fork && !start ? '已绑定原账户' : fork ? '切换并继续' : '应用'}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

import { engine, sourceOf, relayAgent } from '../../protocol/profiles'
import { Input } from '@/components/ui/input'
import { AccountData } from './account-data'
import { useEffectEvent, useEffect, useState, useContext } from 'react'
import { ChevronDown, Check, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { effortLabels, type Selection, type RouteState } from '../../protocol/routing'
import { QuotaBadge } from './quota-badge'
import type { Session } from '../../protocol'
import { busy, explain } from './session-state'

function title(model?: string) {
  return (
    model
      ?.replace(/^gemini-/, 'Gemini ')
      .replace(/^gpt-/, 'GPT-')
      .replace(/-([a-z])([a-z]*)$/i, (_, a: string, b: string) => ` ${a.toUpperCase()}${b}`) ??
    '默认模型'
  )
}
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
    selected?.models.filter((m) => `${m.id} ${title(m.id)}`.toLowerCase().includes(needle)) ?? []
  const model = selected?.models.find((m) => m.id === choice.model)
  const label =
    route?.profiles.find((p) => p.id === current?.profile)?.name ??
    (current ? (routing.inactive ? '账户已停用' : '账户已删除') : undefined)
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
          variant="ghost"
          aria-label="账户、模型与推理等级"
          className="min-w-0 gap-1.5 px-1.5 text-xs font-normal"
        >
          {saving && <LoaderCircle className="size-3 animate-spin" />}
          <span className="truncate">
            {label} <b className="font-medium text-foreground">{title(current?.model)}</b>{' '}
            {current?.effort && effortLabels[current.effort]}
          </span>
          <ChevronDown className="size-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        className="z-50 w-80 rounded-2xl bg-popover p-2 text-xs shadow-floating"
      >
        <div className="mb-1 flex items-center gap-1 overflow-x-auto">
          {route?.profiles.map((p) => (
            <Button
              key={p.id}
              title={`${p.name} · ${p.provider === 'relay' ? '中转站' : engine(p.provider)}`}
              aria-pressed={choice.profile === p.id}
              className="max-w-40 shrink-0 truncate aria-pressed:bg-foreground/10"
              size="sm"

              variant={choice.profile === p.id ? 'secondary' : 'ghost'}
              onClick={() => {
                setQuery('')
                setChoice({
                  readOnly: current?.readOnly,
                  fullAccess: p.id !== current?.profile ? false : current?.fullAccess,
                  profile: p.id,
                  model:
                    p.models.find((m) => m.id === choice.model)?.id ??
                    (p.provider !== 'chatgpt' && p.provider !== 'antigravity'
                      ? p.models[0]?.id
                      : undefined),
                  effort: p.models
                    .find((m) => m.id === choice.model)
                    ?.levels.includes(choice.effort ?? 'low')
                    ? choice.effort
                    : undefined
                })
              }}
            >
              {p.name}
            </Button>
          ))}
        </div>
        {fork && <p className="px-2 pb-1 text-muted-foreground">将新建会话，原会话和草稿保留</p>}
        {selected && selected.models.length > 6 && (
          <Input
            aria-label="搜索模型"
            className="mb-1 h-8 border-0 bg-muted text-xs shadow-none"
            placeholder="搜索模型"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        {selected?.provider === 'relay' && (
          <div className="mb-1 flex items-center gap-1" aria-label="执行器">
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
        {needle && !options.length && <p className="p-2 text-muted-foreground">没有匹配的模型</p>}
        <div className="max-h-48 overflow-y-auto border-y border-border py-1">
          {((selected?.provider === 'chatgpt' || selected?.provider === 'antigravity') && !needle
            ? [undefined, ...options]
            : options
          ).map((m) => (
            <Button
              key={m?.id ?? 'auto'}
              variant="ghost"
              size="sm"
              className="w-full justify-start font-normal"
              onClick={() =>
                setChoice({
                  ...choice,
                  model: m?.id,
                  agent: selected?.provider === 'relay' ? (choice.agent ?? 'auto') : undefined,
                  effort:
                    choice.effort && m?.levels.includes(choice.effort) ? choice.effort : undefined
                })
              }
            >
              <span className="truncate" title={m?.id}>
                {title(m?.id)}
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
        <Button
          disabled={
            saving ||
            locked ||
            (fork && !start) ||
            !selected ||
            quotas[sourceOf(choice.profile)]?.status === 'signedOut'
          }
          size="sm"
          variant="ghost"
          className="mt-1 w-full text-xs text-muted-foreground"
          onClick={() => void save(choice, true)}
        >
          {route?.preferred?.profile === choice.profile &&
          (route.preferred.agent ?? 'auto') === (choice.agent ?? 'auto') &&
          route.preferred.model === choice.model &&
          route.preferred.effort === choice.effort
            ? '✓ 新会话默认选择'
            : '设为新会话默认账户与模型'}
        </Button>
        {selected?.provider === 'chatgpt' && (
          <Button
            size="xs"
            variant="ghost-muted"
            disabled={saving || locked}
            onClick={() => void routing.discover(choice.profile)}
          >
            刷新可用模型
          </Button>
        )}
        {error && (
          <p role="alert" className="p-2 text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between gap-2 pt-2 pl-1">
          <QuotaBadge usage={quotas[sourceOf(choice.profile)]} />
          {!locked && (
            <span className="mr-auto text-2xs text-muted-foreground">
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

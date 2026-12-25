import { AccountData } from './account-data'
import { useEffect, useState, useContext } from 'react'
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
      ?.replace(/^gpt-/, 'GPT-')
      .replace(/-([a-z])([a-z]*)$/i, (_, a: string, b: string) => ` ${a.toUpperCase()}${b}`) ??
    '默认模型'
  )
}
export function useRouting(session: Session, local: boolean) {
  const [route, setRoute] = useState<RouteState>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const profile = route?.current.profile
  useEffect(() => {
    if (!local) {
      return
    }
    let live = true
    window.nexus.routing(session.id).then(
      (value) => {
        if (live) {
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
  }, [session.id, local])
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState<Selection>({ profile: 'default' })
  const data = useContext(AccountData)
  const quotas = { default: data?.accounts.usage, secondary: data?.accounts.secondary }
  const usage = profile ? quotas[profile] : undefined
  async function save(choice: Selection) {
    setSaving(true)
    setError('')
    try {
      setRoute(await window.nexus.routing(session.id, choice))
      return true
    } catch (reason) {
      setError(explain(reason))
      return false
    } finally {
      setSaving(false)
    }
  }
  return { route, usage, error, saving, save, open, setOpen, choice, setChoice, quotas }
}
export function ModelPicker({
  session,
  routing
}: {
  session: Session
  routing: ReturnType<typeof useRouting>
}) {
  const { route, error, saving, save, open, setOpen, choice, setChoice, quotas } = routing
  const current = route?.current
  const selected = route?.profiles.find((p) => p.id === choice.profile)
  const model = selected?.models.find((m) => m.id === choice.model)
  const label = route?.profiles.find((p) => p.id === current?.profile)?.name
  const locked = busy(session) || !!session.queue.items.length
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next && current) {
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
        <div className="mb-1 flex items-center gap-1">
          {route?.profiles.map((p) => (
            <Button
              key={p.id}
              aria-pressed={choice.profile === p.id}
              className="aria-pressed:bg-foreground/10"
              size="sm"
              disabled={session.hasThread && p.id !== current?.profile}
              variant={choice.profile === p.id ? 'secondary' : 'ghost'}
              onClick={() =>
                setChoice({
                  readOnly: current?.readOnly,
                  fullAccess: current?.fullAccess,
                  profile: p.id,
                  model: p.models.find((m) => m.id === choice.model)?.id,
                  effort: p.models
                    .find((m) => m.id === choice.model)
                    ?.levels.includes(choice.effort ?? 'low')
                    ? choice.effort
                    : undefined
                })
              }
            >
              {p.name}
            </Button>
          ))}
        </div>
        {session.hasThread && route && route.profiles.length > 1 && (
          <p className="px-2 pb-1 text-muted-foreground">新建会话可切换账户</p>
        )}
        <div className="max-h-48 overflow-y-auto border-y border-border py-1">
          {[undefined, ...(selected?.models ?? [])].map((m) => (
            <Button
              key={m?.id ?? 'auto'}
              variant="ghost"
              size="sm"
              className="w-full justify-start font-normal"
              onClick={() =>
                setChoice({
                  ...choice,
                  model: m?.id,
                  effort:
                    choice.effort && m?.levels.includes(choice.effort) ? choice.effort : undefined
                })
              }
            >
              {title(m?.id)}
              {m?.id === choice.model && <Check className="ml-auto size-3.5" />}
            </Button>
          ))}
        </div>
        {model && (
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
        {error && (
          <p role="alert" className="p-2 text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between gap-2 pt-2 pl-1">
          <QuotaBadge usage={quotas[choice.profile]} />
          {locked && <span className="text-muted-foreground">任务结束后可切换</span>}
          <Button
            size="sm"
            disabled={!route || saving || locked}
            onClick={async () => {
              if (await save(choice)) {
                setOpen(false)
              }
            }}
          >
            应用
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

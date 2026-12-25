import { useMergeBranches, type BranchEntries } from './merge-branches'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Combine, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Session, Snapshot } from '../../protocol'
import type { MergeInput, MergeSource } from '../../protocol/merge'
import { contextLimit, maxSelections, planMerge, roles } from '../../protocol/merge-history'
import { busy, explain } from './session-state'

type Props = {
  snapshot: Snapshot
  current: Session
  onClose: () => void
  onMerged: (id: string) => void
}

function freeze(snapshot: Snapshot, workspaceId: string) {
  const sessions = snapshot.sessions.filter((s) => s.workspaceId === workspaceId)
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const events = new Map<string, Snapshot['events']>()
  const choices = new Map<string, MergeSource>()
  for (const event of snapshot.events) {
    const session = byId.get(event.sessionId)
    if (!session) {
      continue
    }
    const list = events.get(session.id) ?? []
    list.push(event)
    events.set(session.id, list)
    if (event.type === 'done' || event.type === 'error') {
      choices.set(session.id, { id: session.id, title: session.title, sequence: event.sequence })
    }
  }
  function preview(selected: MergeSource[], mode: MergeInput['mode'], branches: BranchEntries) {
    try {
      const plan = planMerge(
        mode,
        selected,
        (id) => byId.get(id)?.sources ?? [],
        (source) => {
          const list = events.get(source.id)?.filter((item) => item.sequence <= source.sequence)
          if (list?.at(-1)?.sequence !== source.sequence) {
            throw new Error('历史尚未同步完成，请稍后重新打开')
          }
          if (byId.get(source.id)?.hasCarry && !branches.has(source.id)) {
            throw new Error('正在读取分支继承的历史…')
          }
          return [...(branches.get(source.id) ?? []), ...list]
        }
      )
      return { plan }
    } catch (error) {
      return { error: explain(error) }
    }
  }
  return { sessions, choices, preview, hostId: snapshot.hostId }
}

function Preview({ plan }: { plan: ReturnType<typeof planMerge> }) {
  const { context, overflow, records } = plan
  const compact = records.some((item) => item.summary)
  return (
    <section className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">首轮将带入</span>
        <span className="text-muted-foreground tabular-nums">
          {records.length} 个来源 · {context.length.toLocaleString()} 字符
        </span>
      </div>
      {overflow && (
        <p role="status" className="font-medium">
          合并历史超过 {contextLimit.toLocaleString()} 字符，已自动改用摘要。
        </p>
      )}
      {compact && (
        <p className="text-muted-foreground">
          摘要仅摘录首次和最近的请求、最后回复及结束状态。可从来源返回查看原文。
        </p>
      )}
      {records.map((item) => (
        <details key={item.id} className="group">
          <summary className="rounded-md py-1.5 hover:bg-accent">
            <span className="wrap-anywhere">{item.title}</span>
            <span className="ml-2 text-muted-foreground tabular-nums">
              {item.summary ? '摘要' : '完整'} · 原会话 {item.messages} 条消息 · {item.tools}{' '}
              条工具记录
            </span>
          </summary>
          <div className="max-h-48 space-y-2 overflow-auto rounded-md bg-muted p-2 select-text">
            {item.entries.map(({ sequence, type, text }) => (
              <div key={`${sequence}.${type}`} className="whitespace-pre-wrap wrap-anywhere">
                <span className="mr-2 text-muted-foreground">{roles[type]}</span>
                {text}
              </div>
            ))}
          </div>
        </details>
      ))}
    </section>
  )
}

export function MergeDialog({ snapshot, current, onClose, onMerged }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [frozen] = useState(() => freeze(snapshot, current.workspaceId))
  const [title, setTitle] = useState(() => `合并 · ${current.title}`.slice(0, 80).toWellFormed())
  const [mode, setMode] = useState<MergeInput['mode']>('full')
  const [selected, setSelected] = useState(() => {
    const source = frozen.choices.get(current.id)
    return source ? [source] : []
  })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const branches = useMergeBranches(frozen.sessions)
  const { plan, error: problem } = useMemo(
    () => frozen.preview(selected, mode, branches.entries),
    [frozen, selected, mode, branches.entries]
  )
  const ready = !!plan && selected.length >= 2 && title.trim() && frozen.hostId === snapshot.hostId

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  function move(index: number, offset: number) {
    const updated = [...selected]
    updated.splice(index + offset, 0, ...updated.splice(index, 1))
    setSelected(updated)
  }

  async function submit() {
    if (!ready || pending) {
      return
    }
    setPending(true)
    setError('')
    try {
      const sessionId = await window.nexus.merge({
        workspaceId: current.workspaceId,
        title: title.trim(),
        mode,
        sources: selected.map(({ id, sequence, title }) => ({ id, sequence, title }))
      })
      onMerged(sessionId)
    } catch (reason) {
      setError(explain(reason))
      setPending(false)
    }
  }

  const rows = [...frozen.sessions].sort((a, b) => {
    const index = (id: string) => selected.findIndex((s) => s.id === id) + 1 || Infinity
    return index(a.id) - index(b.id)
  })
  return (
    <dialog
      ref={dialog}
      aria-labelledby="merge-heading"
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) {
          onClose()
        }
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-full max-w-lg overflow-auto rounded-2xl bg-popover p-0 text-xs leading-5 text-popover-foreground shadow-floating backdrop:bg-foreground/25"
    >
      <fieldset disabled={pending} className="min-w-0 space-y-4 p-5">
        <header className="flex items-center gap-2">
          <Combine className="size-4" />
          <h2 id="merge-heading" className="flex-1 text-sm font-semibold">
            合并会话
          </h2>
          <Button size="icon-sm" variant="ghost-muted" aria-label="关闭" onClick={onClose}>
            <X />
          </Button>
        </header>
        <label className="flex items-center gap-3">
          <span className="shrink-0">新会话名称</span>
          <input
            value={title}
            maxLength={80}
            onChange={(event) => setTitle(event.target.value)}
            className="h-8 min-w-0 flex-1 rounded-md bg-muted px-2.5 text-sm"
          />
        </label>
        <section>
          <p className="mb-1 text-muted-foreground">
            选择 2–{maxSelections} 个来源 · 仅包含打开预览时已结束的轮次
          </p>
          <div className="max-h-48 overflow-auto">
            {rows.map((session) => {
              const { id } = session
              const index = selected.findIndex((item) => item.id === id)
              const choice = frozen.choices.get(id)
              const checked = index !== -1
              return (
                <div key={id} className="flex items-center rounded-md px-1 hover:bg-accent">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!choice || (!checked && selected.length >= maxSelections)}
                      className="size-3.5 shrink-0 accent-primary"
                      onChange={() => {
                        if (choice) {
                          setSelected(
                            checked
                              ? selected.filter((item) => item.id !== id)
                              : [...selected, choice]
                          )
                        }
                      }}
                    />
                    <span className="truncate text-sm">{session.title}</span>
                    <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
                      {choice
                        ? `${busy(session) ? '执行中 · ' : ''}#${choice.sequence}`
                        : '暂无已结束轮次'}
                    </span>
                  </label>
                  {checked && (
                    <>
                      <Button
                        size="icon-sm"
                        variant="ghost-muted"
                        aria-label={`上移 ${session.title}`}
                        disabled={!index}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost-muted"
                        aria-label={`下移 ${session.title}`}
                        disabled={index === selected.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown />
                      </Button>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </section>
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {(['full', 'summary'] as const).map((value) => (
            <Button
              key={value}
              variant="ghost"
              size="sm"
              aria-pressed={mode === value}
              className="flex-1 text-xs text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground"
              onClick={() => setMode(value)}
            >
              {value === 'full' ? '完整上下文' : '仅摘要'}
            </Button>
          ))}
        </div>
        {plan && selected.length >= 2 && <Preview plan={plan} />}
        <p className="text-muted-foreground">保留原会话和草稿。不会重放命令、审批或合并文件。</p>
        {(error || problem) && (
          <p role="alert" className="text-destructive">
            {error || branches.error || problem}
          </p>
        )}
        <footer className="flex items-center justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button size="sm" disabled={!ready || pending} onClick={() => void submit()}>
            {pending ? '正在合并…' : '新建合并会话'}
          </Button>
        </footer>
      </fieldset>
    </dialog>
  )
}

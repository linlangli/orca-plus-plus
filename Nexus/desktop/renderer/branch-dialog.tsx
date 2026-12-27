import { AccountData } from './account-data'
import { accountName } from './account-name'
import { draftReferences, stripReferences, draftImages, useBranchImages } from './branch-images'
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { GitBranch, RotateCcw, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { redactString } from '../../core/shared/observability/redactor'
import { inheritedMessages, planMerge } from '../../protocol/merge-history'
import type { Session, Snapshot } from '../../protocol'
import type { Selection } from '../../protocol/routing'
import { engine, sourceOf } from '../../protocol/profiles'
import { explain } from './session-state'

type Event = Snapshot['events'][number]
export type Branch = {
  event?: Event
  action: 'edit' | 'retry' | 'fork' | 'side' | 'switch' | 'compact'
  choice?: Selection
}
export const BranchContext = createContext<((b: Branch) => void) | undefined>(undefined)
export function BranchButtons({ event }: { event: Event }) {
  const open = useContext(BranchContext)
  if (!open) {
    return null
  }
  const user = event.type !== 'delta'
  return (
    <>
      <Button
        size="xs"
        variant="ghost-muted"
        title="从这里分叉"
        aria-label="从这里分叉"
        onClick={() => open({ event, action: 'fork' })}
      >
        <GitBranch />
      </Button>
      <Button
        size="xs"
        variant="ghost-muted"
        title={user ? '编辑并分叉' : '重新生成'}
        aria-label={user ? '编辑并分叉' : '重新生成'}
        onClick={() => open({ event, action: user ? 'edit' : 'retry' })}
      >
        {user ? <Pencil /> : <RotateCcw />}
      </Button>
    </>
  )
}

export function BranchDialog({
  branch,
  snapshot,
  session,
  choose,
  close,
  refresh
}: {
  branch: Branch
  snapshot: Snapshot
  session: Session
  choose: (id: string) => void
  close: () => void
  refresh: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { event, action } = branch
  const side = action === 'side'
  const [mode, setMode] = useState<'summary' | 'full' | 'none'>(
    action === 'compact' || action === 'switch' ? 'summary' : 'full'
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [title, setTitle] = useState(
    `${session.title} · ${action === 'compact' ? '摘要' : '分支'}`.slice(0, 80)
  )
  const [route, setRoute] = useState<Awaited<ReturnType<typeof window.nexus.routing>>>()
  const [events] = useState(() => snapshot.events.filter((e) => e.sessionId === session.id))
  const original =
    action === 'edit' ? event : events.find((e) => e.type === 'user' && e.runId === event?.runId)
  const retry = action === 'edit' || action === 'retry'
  const [draft, setDraft] = useState(() =>
    side
      ? ''
      : retry
        ? (original?.text.replace(/\n📎 图片 × \d+$/, '') ?? '')
        : (localStorage.getItem(`draft.${snapshot.hostId}.${session.id}`) ?? '')
  )
  const [savedImages] = useState(() =>
    side ? undefined : draftImages(`images.${snapshot.hostId}.${session.id}`)
  )
  const expected = retry ? Number(original?.text.match(/\n📎 图片 × (\d+)$/)?.[1] ?? 0) : 0
  const hasRefs = retry && !!original?.text.includes('\n\n引用 · ')
  const attachmentsFor = expected || hasRefs ? original?.runId : undefined
  const refKey = `citations.${snapshot.hostId}.${session.workspaceId}.`
  const [savedRefs] = useState(() => (side ? [] : draftReferences(refKey + session.id)))
  const references = retry ? (route?.references ?? []) : savedRefs
  const { images, refs, roleFrom, blocked, controls } = useBranchImages(
    session,
    retry ? route?.images : savedImages,
    !!route && expected > 0 && expected !== route.images?.length,
    references,
    !!route && hasRefs && !references.length
  )
  useEffect(() => {
    const el = ref.current
    el?.showModal()
    window.nexus
      .routing(session.id, undefined, { attachmentsFor })
      .then(setRoute, (e) => setError(explain(e)))
    return () => el?.close()
  }, [session.id, attachmentsFor])
  const choice = branch.choice ?? route?.current
  const accountData = useContext(AccountData)
  const profile = route?.profiles.find((p) => p.id === choice?.profile)
  const chat =
    side || snapshot.workspaces.find((w) => w.id === session.workspaceId)?.kind === 'chat'
  const cutoff = event ? events.findIndex((e) => e.sequence === event.sequence) : events.length
  const plan = useMemo(() => {
    if (mode === 'none') {
      return undefined
    }
    let end = retry
      ? events.findIndex((e) => e.sequence === original?.sequence)
      : event
        ? cutoff + 1
        : cutoff
    if (event?.type === 'delta' && !retry) {
      while (events[end]?.type === 'delta' && events[end].runId === event.runId) {
        end++
      }
    }
    const selected = events
      .slice(0, Math.max(0, end))
      .filter((e) => ['user', 'delta', 'steer'].includes(e.type))
    const history = [...inheritedMessages(route?.inherited), ...selected].map((e) => ({
      ...e,
      text: redactString(e.text)
    }))
    const last = history.at(-1)
    return last
      ? planMerge(
          mode,
          [{ id: session.id, title: redactString(session.title), sequence: last.sequence }],
          () => [],
          () => history
        )
      : undefined
  }, [mode, retry, events, original, event, cutoff, route?.inherited, session.id, session.title])
  const api = window.nexus
  const [created, setCreated] = useState<string>()
  async function create() {
    if (!choice || !profile || busy || blocked) {
      return
    }
    setBusy(true)
    setError('')
    try {
      const id = created ?? (chat ? await api.newChat() : await api.newSession(session.workspaceId))
      setCreated(id)
      await api.rename('session', id, title.trim())
      if (images) {
        localStorage.setItem(`images.${snapshot.hostId}.${id}`, JSON.stringify(images))
      } else {
        localStorage.removeItem(`images.${snapshot.hostId}.${id}`)
      }
      const text = retry ? stripReferences(draft, references) : draft
      if (refs.length) {
        localStorage.setItem(refKey + id, JSON.stringify(refs))
      } else {
        localStorage.removeItem(refKey + id)
      }
      if (text) {
        localStorage.setItem(`draft.${snapshot.hostId}.${id}`, text)
      } else {
        localStorage.removeItem(`draft.${snapshot.hostId}.${id}`)
      }
      await api.routing(
        id,
        { ...choice, chatEdit: undefined, fullAccess: false },
        { carry: plan?.context, roleFrom: side ? undefined : roleFrom }
      )
      if (action === 'retry') {
        try {
          await api.send(id, text, refs, crypto.randomUUID(), images)
          localStorage.removeItem(refKey + id)
          localStorage.removeItem(`images.${snapshot.hostId}.${id}`)
          localStorage.removeItem(`draft.${snapshot.hostId}.${id}`)
        } catch (e) {
          localStorage.setItem(`send-error.${snapshot.hostId}.${id}`, explain(e))
          refresh()
          choose(id)
          close()
          return
        }
      }
      refresh()
      choose(id)
      close()
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={ref}
      aria-label="新会话预览"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) {
          close()
        }
      }}
      className="m-auto max-h-[90dvh] overflow-auto w-full max-w-lg space-y-3 rounded-2xl bg-popover p-5 text-xs text-popover-foreground shadow-floating backdrop:bg-foreground/25"
    >
      <h2 className="text-sm font-semibold">
        {
          {
            edit: '编辑并分叉',
            retry: '在新会话重新生成',
            fork: '从这里分叉',
            side: '从主对话继续临时聊天',
            switch: '切换账户并继续',
            compact: '压缩为新会话'
          }[action]
        }
      </h2>
      <p>
        {profile
          ? accountName(profile, accountData?.accounts[sourceOf(profile.id)])
          : route
            ? '请先选择可用账户'
            : '读取会话…'}{' '}
        · {choice?.model ?? '默认模型'} · {engine(profile?.provider, choice)}
      </p>
      <Input
        aria-label="新会话名称"
        maxLength={80}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="flex gap-1">
        {(['summary', 'full', 'none'] as const).map((m) => (
          <Button
            key={m}
            size="sm"
            variant={m === mode ? 'secondary' : 'ghost'}
            onClick={() => setMode(m)}
          >
            {{ summary: '摘要', full: '历史正文', none: '不携带' }[m]}
          </Button>
        ))}
      </div>
      <p className="text-muted-foreground">
        {plan?.overflow ? '正文过长，已转为摘要。' : ''}
        {mode === 'summary' || plan?.overflow ? '摘要仅摘录首尾请求和最后回复的片段。' : ''}
        历史只带入对话文字，不继承工具、审批或完全访问权限。原会话保留。
      </p>
      {plan && (
        <details>
          <summary className="cursor-pointer">
            查看随首条消息发送的历史 · {plan.context.length} 字符
          </summary>
          <pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-2 select-text">
            {plan.records
              .flatMap((r) => r.entries)
              .filter((e) => ['user', 'delta', 'steer'].includes(e.type))
              .map((e) => `${e.type === 'delta' ? '助手' : '用户'} · ${e.text}`)
              .join('\n\n')}
          </pre>
        </details>
      )}
      {side ? (
        <p className="text-muted-foreground">
          从最近完成的回复开始，不复制草稿、附件或 Bot 角色。聊天记录会保留。
        </p>
      ) : (
        controls
      )}
      <Textarea
        aria-label="分支草稿"
        className="max-h-32"
        value={retry ? stripReferences(draft, references) : draft}
        placeholder="新会话草稿"
        onChange={(e) => setDraft(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" disabled={busy} onClick={close}>
          取消
        </Button>
        <Button
          size="sm"
          disabled={
            busy ||
            blocked ||
            !profile ||
            !route ||
            draft.length > 24000 ||
            !title.trim() ||
            snapshot.hasMore ||
            cutoff < 0 ||
            (retry && !original) ||
            (action === 'retry' && !draft.trim())
          }
          onClick={() => void create()}
        >
          {action === 'retry' ? '确认并发送' : '创建并继续'}
        </Button>
      </div>
    </dialog>
  )
}

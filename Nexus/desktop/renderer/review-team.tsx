import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { botGroupMentions } from '../../../src/shared/bots/bot-group-mentions'
import { redactString } from '../../../src/shared/observability/redactor'
import type { Session, Snapshot } from '../../protocol'
import { InsertDraft } from './tool-draft'
import { explain, busy } from './session-state'
import { z } from 'zod'

const jobsSchema = z
  .array(
    z.object({
      name: z.string(),
      id: z.uuid().optional(),
      run: z.uuid(),
      error: z.string().optional()
    })
  )
  .max(6)
type Jobs = z.infer<typeof jobsSchema>
function load(key: string): Jobs {
  try {
    return jobsSchema.parse(JSON.parse(localStorage.getItem(key) ?? '[]'))
  } catch {
    return []
  }
}
export function ReviewTeam({
  snapshot,
  current,
  workspace,
  bots,
  handoff,
  created
}: {
  snapshot: Snapshot
  current: string
  workspace: string
  bots: Session[]
  handoff: string
  created: (id: string) => void
}) {
  const key = ['reviews', snapshot.hostId, workspace, current].join('.')
  const [jobs, set] = useState(() => load(key))
  const [ids, pick] = useState<string[]>([])
  const [error, fail] = useState('')
  const [pending, wait] = useState(false)
  const live = useRef(false)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  function address() {
    const mentions = botGroupMentions(
      handoff,
      bots.map((b) => ({ id: b.id, name: b.title })),
      bots.map((b) => b.id)
    ).filter((m) => m.leading)
    const selected = [...new Set(mentions.flatMap((m) => m.ids))]
    if (!selected.length || mentions.some((m) => m.match === 'ambiguous' || m.match === 'none')) {
      fail('请在开头用 @名称 或 @everyone 指定成员，重名时请手动勾选')
      return
    }
    fail('')
    pick(selected)
  }
  const members = bots.filter((b) => ids.includes(b.id))
  const rows = jobs.map((job) => {
    const session = snapshot.sessions.find((s) => s.id === job.id && s.workspaceId === workspace)
    const active = session?.runId === job.run ? session : undefined
    const events = snapshot.events.filter((e) => e.sessionId === job.id && e.runId === job.run)
    const done = events.some((e) => e.type === 'done')
    const reply = redactString(
      events
        .filter((e) => e.type === 'delta')
        .map((e) => e.text)
        .join('')
    )
    const running = active && busy(active)
    const status =
      job.error ||
      (running
        ? '评审中'
        : active && active.status !== 'idle'
          ? active.status === 'failed'
            ? '失败'
            : '已中断'
          : done
            ? '完成'
            : session?.runId && active
              ? '同步中'
              : pending
                ? '准备中'
                : '未收到结果')
    return {
      ...job,
      session,
      running,
      status,
      reply,
      ready:
        done &&
        !running &&
        !!reply &&
        !snapshot.hasMore &&
        !events.some((e) => e.type === 'error') &&
        (!active || active.status === 'idle')
    }
  })
  async function start() {
    wait(true)
    fail('')
    const batch: Jobs = members.map((b) => ({ name: b.title, run: crypto.randomUUID() }))
    function update() {
      set(batch.map((j) => ({ ...j })))
      try {
        localStorage.setItem(key, JSON.stringify(batch))
      } catch {
        fail('无法保存进度，请在项目列表中查看评审会话')
      }
    }
    update()
    await Promise.all(
      members.map(async (b, i) => {
        const job = batch[i]
        try {
          const result = await window.nexus.project(workspace, { kind: 'invite', botId: b.id })
          if (!result.sessionId) {
            throw new Error('创建失败')
          }
          job.id = result.sessionId
          update()
          if (!live.current) {
            throw new Error('已切换会话，未发送')
          }
          await window.nexus.send(job.id, handoff.trim(), [], job.run)
        } catch (e) {
          job.error = explain(e)
          update()
        }
      })
    )
    wait(false)
  }
  const ready = rows.filter((r) => r.ready)
  const combine = () => ready.map((r) => `【${r.name}】\n${r.reply}`).join('\n\n')
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {bots.map((b) => (
          <label key={b.id} className="flex items-center gap-1 rounded-md bg-muted px-2 py-1">
            <input
              type="checkbox"
              checked={ids.includes(b.id)}
              onChange={(e) =>
                pick(e.target.checked ? [...ids, b.id] : ids.filter((id) => id !== b.id))
              }
            />
            {b.title}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        <Button size="xs" variant="ghost" onClick={address}>
          识别 @成员
        </Button>
        <Button
          size="xs"
          disabled={
            pending ||
            !handoff.trim() ||
            !members.length ||
            members.length > 6 ||
            rows.some((r) => r.running)
          }
          onClick={() => void start()}
        >
          并行评审 ({members.length})
        </Button>
      </div>
      <p className="text-muted-foreground">
        立即发送给所选 Bot（最多 6 个），分别计费。仅汇总最近一组。
      </p>
      {rows.map((r) => (
        <div key={r.run} className="space-y-1">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="xs"
              disabled={!r.session}
              onClick={() => r.id && created(r.id)}
            >
              {r.name}
            </Button>
            <span className="min-w-0 break-words text-muted-foreground">{r.status}</span>
            {r.running && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => void window.nexus.stop(r.run).catch((e) => fail(explain(e)))}
              >
                停止
              </Button>
            )}
            {r.ready && <InsertDraft label={`采纳 ${r.name}`} read={() => r.reply} />}
          </div>
          {r.reply && (
            <details>
              <summary className="cursor-pointer truncate">{r.reply.slice(0, 65)}</summary>
              <p className="whitespace-pre-wrap break-words">{r.reply}</p>
            </details>
          )}
        </div>
      ))}
      {ready.length > 0 && (
        <div className="flex items-center gap-1">
          汇总到原会话草稿 · {ready.length}/{rows.length}
          <InsertDraft label="采纳评审汇总" read={combine} />
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

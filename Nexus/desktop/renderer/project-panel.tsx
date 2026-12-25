import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Snapshot } from '../../protocol'
import type { ProjectSettings, ProjectAction } from '../../protocol/project'
import { explain } from './session-state'

export function ProjectPanel({
  snapshot,
  workspace,
  current,
  created
}: {
  snapshot: Snapshot
  workspace: string
  current?: string
  created: (id: string) => void
}) {
  const project = snapshot.workspaces.find((w) => w.id === workspace)?.projectId
  const memoryKey = `memory-draft.${snapshot.hostId}.${project}`
  const draftKey = `handoff.${snapshot.hostId}.${workspace}.${current}`
  const [settings, set] = useState<ProjectSettings>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [handoff, changeDraft] = useState(() => localStorage.getItem(draftKey) ?? '')
  function saveDraft(key: string, text: string | null) {
    try {
      if (text !== null) {
        localStorage.setItem(key, text)
      } else {
        localStorage.removeItem(key)
      }
    } catch {
      fail('草稿未能保存，请先复制内容')
    }
  }
  function write(text: string) {
    changeDraft(text)
    saveDraft(draftKey, text || null)
  }
  const [saved, mark] = useState(false)
  const bots = snapshot.sessions.filter((s) => s.botAvatar !== undefined)
  useEffect(() => {
    let live = true
    void window.nexus.project(workspace, { kind: 'read' }).then(
      (r) => {
        if (live) {
          const draft = localStorage.getItem(memoryKey)
          set(draft === null ? r.settings : { ...r.settings, memory: draft })
          if (draft !== null) {
            fail('已恢复未保存的项目记忆，请核对后保存')
          }
        }
      },
      (e) => {
        if (live) {
          fail(explain(e))
        }
      }
    )
    return () => {
      live = false
    }
  }, [workspace, memoryKey])
  async function submit(action: ProjectAction) {
    wait(true)
    fail('')
    try {
      const result = await window.nexus.project(workspace, action)
      if (result.sessionId) {
        try {
          if (handoff.trim()) {
            localStorage.setItem(`draft.${snapshot.hostId}.${result.sessionId}`, handoff)
          }
        } catch {
          fail('会话已创建，草稿保存失败，请手动复制')
          return
        }
        write('')
        created(result.sessionId)
      } else {
        saveDraft(memoryKey, null)
        fail('')
        set(result.settings)
        mark(true)
      }
    } catch (e) {
      fail(explain(e))
    } finally {
      wait(false)
    }
  }
  function transfer() {
    const run = snapshot.sessions.find((s) => s.id === current)?.runId
    const reply = snapshot.events
      .filter((e) => e.runId === run && e.type === 'delta')
      .map((e) => e.text)
      .join('')
    if (!reply || reply.length > 24000) {
      fail(reply ? '回复过长，请选取片段' : '当前轮次没有文字回复')
      return
    }
    write(reply)
    fail('')
  }
  return (
    <section className="min-h-0 flex-1 space-y-4 overflow-auto p-3 text-xs">
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {settings && (
        <fieldset disabled={busy} className="space-y-2">
          <div className="flex items-center justify-between">
            <strong>项目记忆</strong>
            <Button
              size="xs"
              variant="secondary"
              onClick={() => void submit({ kind: 'save', settings })}
            >
              {saved ? '已保存' : '保存设置'}
            </Button>
          </div>
          <p className="text-muted-foreground">
            此项目所有工作树共用，每轮发送给模型。请勿填写密钥。
          </p>
          <Textarea
            aria-label="项目记忆"
            className="min-h-28 text-xs"
            placeholder="项目约定、测试命令、长期偏好…"
            maxLength={4000}
            value={settings.memory}
            onChange={(e) => {
              mark(false)
              saveDraft(memoryKey, e.target.value)
              set({ ...settings, memory: e.target.value })
            }}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.shareFiles}
              onChange={(e) => {
                mark(false)
                set({ ...settings, shareFiles: e.target.checked })
              }}
            />
            允许全部已配对设备只读访问本项目文件与 Git 差异
          </label>
        </fieldset>
      )}
      <fieldset disabled={busy} className="space-y-2">
        <div className="flex items-center justify-between">
          <strong>交给 Bot</strong>
          <Button
            size="xs"
            variant="ghost"
            disabled={!!handoff || snapshot.hasMore}
            onClick={transfer}
          >
            带入当前回复
          </Button>
        </div>
        <Textarea
          aria-label="交接草稿"
          className="min-h-20 text-xs"
          maxLength={24000}
          value={handoff}
          onChange={(e) => write(e.target.value)}
          placeholder="交接说明或评审任务…"
        />
        <p className="text-muted-foreground">
          在当前工作树创建只读评审会话，复制角色指令，使用默认模型。交接内容先存为草稿。
        </p>
        {!bots.length && <p>请先在左侧 Bots 中创建自定义 Bot。</p>}
        {bots.map((b) => (
          <Button
            className="w-full justify-start"
            variant="ghost"
            size="sm"
            key={b.id}
            onClick={() => void submit({ kind: 'invite', botId: b.id })}
          >
            {b.botAvatar || '@'} <span className="truncate">{b.title}</span>
            <span className="ml-auto text-xs text-muted-foreground">新建协作会话</span>
          </Button>
        ))}
      </fieldset>
    </section>
  )
}

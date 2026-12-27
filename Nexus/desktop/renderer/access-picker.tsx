import { useState } from 'react'
import { ShieldCheck, ChevronDown, Check, FolderOpen, FolderPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Session, Snapshot } from '../../protocol'
import type { useRouting } from './model-picker'

export function AccessPicker({
  session,
  chat,
  local,
  routing,
  snapshot,
  choose,
  draft,
  perform,
  disabled
}: {
  session: Session
  chat: boolean
  local: boolean
  routing: ReturnType<typeof useRouting>
  snapshot: Snapshot
  choose: (id: string) => void
  draft: string
  perform: (task: () => Promise<void>) => Promise<void>
  disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const [automatic, setAutomatic] = useState(false)
  const current = routing.route?.current
  const folders = snapshot.workspaces.filter((w) => w.kind === 'folder')
  const canEdit = session.canEdit || (!chat && routing.agent === 'Claude Code')
  if (local && routing.agent === 'Gemini CLI') {
    return (
      <span className="px-2 text-xs text-muted-foreground" title="仅处理对话文字，不访问项目文件">
        仅聊天
      </span>
    )
  }
  if (session.roleName && !chat) {
    return <span className="px-2 text-xs text-muted-foreground">只读评审</span>
  }
  const label = chat
    ? '仅聊天'
    : !local
      ? (session.remote?.permission ?? '主机权限')
      : !current
        ? '权限'
        : current.readOnly
          ? '只读'
          : canEdit
            ? current.fullAccess
              ? '完全访问'
              : '编辑需确认'
            : '按需审批'
  function start(workspaceId?: string) {
    setOpen(false)
    void perform(async () => {
      const api = window.nexus
      let target = workspaceId
      let id
      if (!target) {
        const first = await api.chooseFolder()
        if (!first) {
          return
        }
        target = snapshot.sessions.find((s) => s.id === first)?.workspaceId
        if (!target) {
          id = first
        }
      }
      if (target) {
        id = await api.newSession(target)
      }
      if (!id) {
        return
      }
      if (current) {
        await api.routing(id, {
          profile: current.profile,
          agent: current.agent,
          fullAccess: chat && automatic,
          model: current.model,
          effort: current.effort
        })
      }
      if (draft) {
        localStorage.setItem(`draft.${snapshot.hostId}.${id}`, draft)
      }
      choose(id)
    })
  }
  const row = 'w-full justify-start text-xs font-normal'
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setAutomatic(false)
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          aria-label="会话权限"
          className="min-w-0 shrink-0 gap-1 px-1 text-xs font-normal"
        >
          <ShieldCheck className="size-3.5" />
          {label}
          <ChevronDown className="size-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="z-50 w-64 rounded-2xl bg-popover p-2 text-xs shadow-floating"
      >
        {chat ? (
          <>
            <div className="flex items-center gap-2 px-2 py-1 font-medium">
              仅聊天
              <Check className="ml-auto size-3.5" />
            </div>
            <p className="px-2 py-1 text-muted-foreground">可正常收发消息，不访问项目文件。</p>
            <p className="mt-1 border-t border-border px-2 py-2 font-medium">新建项目会话</p>
            {local && (
              <div className="flex gap-1 px-1 pb-1">
                {['编辑需确认', '完全访问'].map((mode) => (
                  <Button
                    key={mode}
                    size="sm"
                    variant="ghost"
                    className="flex-1 text-xs aria-pressed:bg-foreground/10"
                    aria-pressed={automatic === (mode === '完全访问')}
                    onClick={() => setAutomatic(mode === '完全访问')}
                  >
                    {mode}
                  </Button>
                ))}
              </div>
            )}
            <p className="px-2 pb-1 text-muted-foreground">
              {automatic
                ? '复制草稿。无需审批即可执行命令、联网及读写工作树外的文件。'
                : '复制草稿，聊天记录留在原会话。'}
            </p>
            <div className="max-h-40 overflow-auto">
              {folders.map((w) => (
                <Button
                  key={w.id}
                  title={w.path}
                  size="sm"
                  variant="ghost"
                  className={row}
                  disabled={disabled || (local && !current)}
                  onClick={() => start(w.id)}
                >
                  <FolderOpen />
                  <span className="truncate">
                    {snapshot.projects.find((p) => p.id === w.projectId)?.name} · {w.name}
                  </span>
                </Button>
              ))}
            </div>
            {local && (
              <Button
                className={row}
                variant="ghost"
                size="sm"
                disabled={disabled || !current}
                onClick={() => start()}
              >
                <FolderPlus />
                选择文件夹…
              </Button>
            )}
            {!local && !folders.length && <p className="p-2">请先在执行主机上添加项目。</p>}
          </>
        ) : local ? (
          <>
            {['只读', '编辑需确认', '完全访问'].map((mode) => (
              <Button
                key={mode}
                size="sm"
                variant="ghost"
                className={row}
                disabled={disabled || !current || (!canEdit && mode !== '只读')}
                onClick={async () => {
                  if (
                    current &&
                    (await routing.save({
                      ...current,
                      readOnly: mode === '只读',
                      fullAccess: mode === '完全访问'
                    }))
                  ) {
                    setOpen(false)
                  }
                }}
              >
                {mode}
                {label === mode && <Check className="ml-auto size-3.5" />}
              </Button>
            ))}
            <p className="p-2 text-muted-foreground">
              {disabled
                ? '任务和队列结束后可切换。'
                : '完全访问无需审批即可执行命令、联网及读写工作树外的文件。'}
            </p>
            {!canEdit && (
              <Button
                className={row}
                size="sm"
                variant="ghost"
                disabled={disabled || !current}
                onClick={() => start(session.workspaceId)}
              >
                新建可编辑会话
              </Button>
            )}
          </>
        ) : (
          <p className="p-2">{session.remote?.permission} · 请在执行主机上调整会话权限。</p>
        )}
        {routing.error && (
          <p role="alert" className="p-2 text-destructive">
            {routing.error}
          </p>
        )}
      </PopoverContent>
    </Popover>
  )
}

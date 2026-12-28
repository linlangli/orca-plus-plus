import { useState } from 'react'
import { ShieldCheck, ChevronDown, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { chatPermission } from '../../protocol/routing'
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
  const current = routing.route?.current
  const canEdit =
    chat || (routing.route?.thread?.canEdit ?? (session.canEdit || routing.agent === 'Claude Code'))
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
  const label = !local
    ? (session.remote?.permission ?? '主机权限')
    : !current
      ? '权限'
      : chat
        ? chatPermission(current)
        : current.readOnly
          ? '只读'
          : canEdit
            ? current.fullAccess
              ? '完全访问'
              : '编辑需确认'
            : '按需审批'
  function start() {
    setOpen(false)
    void perform(async () => {
      const api = window.nexus
      const id = await api.newSession(session.workspaceId)
      if (current) {
        await api.routing(id, {
          profile: current.profile,
          agent: current.agent,
          fullAccess: false,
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
  const hints: Record<string, string> = {
    仅聊天: '不访问工作目录，不执行命令。',
    编辑需确认: '在会话目录中工作，修改文件前需确认。',
    完全访问: '可直接执行命令、联网和读写其他目录。'
  }
  const row = 'w-full justify-start text-xs font-normal'
  return (
    <Popover open={open} onOpenChange={setOpen}>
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
        className="z-50 w-72 rounded-2xl bg-popover p-2 text-xs shadow-floating"
      >
        {local ? (
          <>
            {[chat ? '仅聊天' : '只读', '编辑需确认', '完全访问'].map((mode) => (
              <Button
                key={mode}
                size="sm"
                variant="ghost"
                aria-pressed={label === mode}
                className={
                  chat
                    ? 'h-auto w-full justify-start px-2 py-2 text-left text-xs font-normal whitespace-normal'
                    : row
                }
                disabled={disabled || !current || (!canEdit && mode !== '只读')}
                onClick={async () => {
                  if (
                    current &&
                    (await routing.save({
                      ...current,
                      chatEdit: chat && mode !== '仅聊天' ? true : undefined,
                      readOnly: mode === '只读',
                      fullAccess: mode === '完全访问'
                    }))
                  ) {
                    setOpen(false)
                  }
                }}
              >
                <span className="min-w-0 flex-1 text-left">
                  <span className="block">{mode}</span>
                  {chat && <span className="mt-1 block text-muted-foreground">{hints[mode]}</span>}
                </span>
                {label === mode && <Check className="ml-auto size-3.5" />}
              </Button>
            ))}
            {(disabled || !chat) && (
              <p className="mt-1 border-t border-border px-2 pt-2 pb-1 text-muted-foreground">
                {disabled
                  ? '任务和队列结束后可切换。'
                  : '完全访问可直接执行命令、联网及读写其他目录。原生工具的更改可能无法撤销。'}
              </p>
            )}
            {!canEdit && (
              <Button
                className={row}
                size="sm"
                variant="ghost"
                disabled={disabled || !current}
                onClick={start}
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

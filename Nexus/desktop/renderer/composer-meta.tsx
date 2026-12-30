import { sourceOf } from '../../protocol/profiles'
import { ContextUsage } from './context-usage'
import { BranchContext } from './branch-dialog'
import { codexBotId } from '../../protocol/bots'
import { QuotaBadge } from './quota-badge'
import { useContext } from 'react'
import { Button } from '@/components/ui/button'
import type { Session, Snapshot } from '../../protocol'
import type { useRouting } from './model-picker'
export function ComposerMeta({
  session,
  snapshot,
  chat,
  local,
  active,
  routing
}: {
  session: Session
  snapshot: Snapshot
  chat: boolean
  local: boolean
  active: boolean
  routing: ReturnType<typeof useRouting>
}) {
  const branch = useContext(BranchContext)
  const usage = routing.usage
  return (
    <div className="flex flex-wrap items-center gap-1 px-2 pt-2 text-xs text-muted-foreground">
      {local && routing.provider && usage?.status !== 'external' && (
        <QuotaBadge
          stale={routing.stale.includes(sourceOf(routing.route?.current.profile ?? 'default'))}
          usage={usage}
        />
      )}
      <ContextUsage
        {...{ session, snapshot }}
        usage={local ? routing.route?.thread?.usage : session.remote?.thread?.usage}
      />
      {branch && session.runId && !active && (
        <Button
          variant="ghost-muted"
          size="xs"
          title="保留原会话，使用摘要开始新会话"
          onClick={() => branch({ action: 'compact' })}
        >
          压缩上下文
        </Button>
      )}
      <span className="truncate">
        {session.roleName
          ? `Bot · ${session.roleName}`
          : session.id === codexBotId || session.botAvatar !== undefined
            ? 'Bot 对话'
            : chat
              ? '独立聊天'
              : session.title}
      </span>
      <span className="ml-auto rounded-md bg-muted px-2 py-0.5">
        ›_　
        {local
          ? routing.provider
            ? routing.agent
            : '未选择'
          : (session.remote?.agent ?? '远端主机')}
      </span>
    </div>
  )
}

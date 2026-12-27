import { useEffect, useState, useRef } from 'react'
import { Layers, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { IntegrationAction, IntegrationView } from '../../protocol/integrations'
import { explain } from './session-state'

export function useIntegrations(session?: string, bot?: string) {
  const [view, set] = useState<IntegrationView>({ items: [], targets: [] })
  const [error, fail] = useState('')
  const [pending, wait] = useState(true)
  const request = useRef(0)
  async function run(action: IntegrationAction) {
    const key = ++request.current
    wait(true)
    fail('')
    try {
      const result = await window.nexus.integrations(action)
      if (key === request.current) {
        set(result)
        return result
      }
    } catch (e) {
      if (key === request.current) {
        fail(explain(e))
      }
    } finally {
      if (key === request.current) {
        wait(false)
      }
    }
  }
  useEffect(() => {
    void run({ kind: 'list', session, bot })
  }, [session, bot])
  return { view, run, error, pending, fail }
}
type SelectionProps = {
  session?: string
  bot?: string
  insert?: (name: string) => void
  limited?: boolean
}
function Options({ session, bot, insert, limited }: SelectionProps) {
  const { view, run, error, pending } = useIntegrations(session, bot)
  const items = view.items.filter((e) => !limited || e.kind === 'skill')
  return (
    <>
      <div className="flex items-center justify-between gap-2 px-2 py-1 font-medium">
        {bot ? '分配给此机器人' : '本次会话'}
        {session && (
          <Button
            variant="ghost"
            size="xs"
            disabled={pending || !items.some((e) => !e.active)}
            onClick={() => void run({ kind: 'reset', session })}
          >
            <RotateCcw />
            恢复默认
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="p-2 text-destructive">
          {error}
        </p>
      )}
      {!items.length && !error && (
        <p className="p-2 text-muted-foreground">
          {pending ? '正在读取…' : '暂无可用工具，请从账户菜单添加或分配。'}
        </p>
      )}
      {(['skill', 'mcp'] as const).map((kind) => {
        const group = items.filter((e) => e.kind === kind)
        return group.length ? (
          <div key={kind} className="border-t border-border py-1">
            <div className="px-2 py-1 text-muted-foreground">
              {kind === 'skill' ? 'Skill' : 'MCP 服务器'}
            </div>
            {group.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-2 px-2 py-1.5">
                {insert && kind === 'skill' ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    title="插入技能指令"
                    onClick={() => insert(e.name)}
                    disabled={!e.active || pending}
                    className="min-w-0 justify-start px-0"
                  >
                    <span className="truncate">/{e.name}</span>
                  </Button>
                ) : (
                  <span className="truncate">{e.name}</span>
                )}
                {!e.enabled && <span className="text-muted-foreground">已停用</span>}
                <Switch
                  size="compact"
                  aria-label={e.name}
                  checked={e.active}
                  disabled={pending || !e.enabled}
                  onCheckedChange={(on) => {
                    if (bot) {
                      void run({ kind: 'assign', bot, on, id: e.id })
                    } else if (session) {
                      void run({ kind: 'toggle', session, on, id: e.id })
                    }
                  }}
                />
              </div>
            ))}
          </div>
        ) : null
      })}
      {session && (
        <p className="px-2 py-1 text-muted-foreground">
          {limited ? '当前模式仅支持手动选择技能。' : '点击技能名插入指令。开关从下一轮生效。'}
        </p>
      )}
    </>
  )
}
export function ToolSelection(props: SelectionProps) {
  const [open, set] = useState(false)
  return (
    <Popover open={open} onOpenChange={set}>
      <PopoverTrigger asChild>
        <Button
          size={props.bot ? 'sm' : 'icon-sm'}
          variant="ghost"
          aria-label={props.bot ? '分配工具' : '会话工具'}
          title={props.bot ? '分配工具' : '会话工具'}
        >
          <Layers />
          {props.bot && '分配 Skill 和 MCP'}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        className="z-50 max-h-96 w-72 overflow-y-auto rounded-xl p-2 text-xs"
        onCloseAutoFocus={(e) => {
          if (props.insert) {
            e.preventDefault()
          }
        }}
      >
        <Options
          {...props}
          insert={
            props.insert
              ? (name) => {
                  set(false)
                  props.insert?.(name)
                }
              : undefined
          }
        />
      </PopoverContent>
    </Popover>
  )
}

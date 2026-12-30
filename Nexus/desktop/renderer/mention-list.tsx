import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import type { Integration } from '../../protocol/integrations'
import { reference } from '../../protocol/integration-mentions'
import { Blocks, FileText, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Session } from '../../protocol'
import { BotPicture } from './bot-picture'
export type Option = {
  id: string
  name: string
  type: string
  detail: string
  pick: () => void
  review?: () => void
  bot?: Session
}

export function integrationOptions(
  items: Integration[] | undefined,
  trigger: string,
  query: string,
  put: (token: string) => void
) {
  const options: Option[] = []
  for (const item of items ?? []) {
    const skill = item.kind === 'skill'
    if (
      skill !== (trigger === '$') ||
      (!skill && !item.tools.some((t) => t.permission !== 'deny'))
    ) {
      continue
    }
    const token = reference(item)
    if (
      ![item.name, token.slice(1), item.description].some((s) => s.toLowerCase().includes(query))
    ) {
      continue
    }
    options.push({
      id: item.id,
      name: item.name,
      type: skill ? 'Skill' : 'MCP',
      detail: skill
        ? item.description
        : item.tools
            .filter((t) => t.permission !== 'deny')
            .map((t) => t.name)
            .join(' · '),
      pick: () => put(token)
    })
  }
  return options
}

export function MentionList({
  uid,
  trigger,
  open,
  options,
  selected,
  limited,
  local,
  error,
  fileMode,
  pending
}: {
  uid: string
  trigger: string
  open: boolean
  options: Option[]
  selected: number
  limited: boolean
  local: boolean
  error: string
  fileMode?: 'only' | 'mixed'
  pending: boolean
}) {
  const title =
    fileMode === 'only'
      ? '工作树文件'
      : fileMode === 'mixed'
        ? '机器人与文件 · @/ 只搜文件'
        : trigger === '@'
          ? local
            ? '机器人'
            : '远端机器人'
          : trigger === '$'
            ? 'Skill'
            : 'MCP 服务器'
  const unavailable = limited && trigger === '#'
  return (
    <Popover open={open}>
      <PopoverAnchor className="pointer-events-none absolute inset-x-0 top-0 h-px" />
      <PopoverContent
        side="top"
        align="start"
        sideOffset={6}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="z-50 w-96 max-w-[var(--radix-popover-trigger-width)] rounded-xl p-1.5"
      >
        <div
          id={uid}
          role="listbox"
          aria-label={title}
          className="max-h-[min(40vh,20rem)] overflow-y-auto text-xs"
        >
          <div className="px-2 py-1 text-muted-foreground">{title}</div>
          {options.map((o, i) => (
            <div key={o.id} className="flex items-center gap-1">
              <Button
                id={uid + i}
                role="option"
                aria-selected={i === selected}
                size="sm"
                variant={i === selected ? 'secondary' : 'ghost'}
                className="flex h-auto min-w-0 flex-1 justify-start gap-2 px-2 py-2 text-xs"
                onMouseDown={(e) => e.preventDefault()}
                onClick={o.pick}
              >
                {o.type === 'Bot' ? (
                  <BotPicture session={o.bot} />
                ) : o.type === 'File' ? (
                  <FileText />
                ) : o.type === 'Skill' ? (
                  <Sparkles />
                ) : (
                  <Blocks />
                )}
                <span className="truncate">{o.name}</span>
                <span className="min-w-0 flex-1 truncate text-left font-normal text-muted-foreground">
                  {o.detail}
                </span>
              </Button>
              {o.review && (
                <Button
                  size="xs"
                  variant="ghost"
                  className="text-muted-foreground"
                  title="新建项目只读评审"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={o.review}
                >
                  只读评审
                </Button>
              )}
            </div>
          ))}
          {!options.length && (
            <p className="p-2 text-muted-foreground">
              {unavailable
                ? '当前模式不支持 MCP'
                : error ||
                  (pending ? (fileMode ? '搜索文件…' : '读取会话工具…') : '无匹配项，按 Esc 关闭')}
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

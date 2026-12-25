import { useEffect, useRef, useState, type ReactNode, type ReactElement } from 'react'
import * as Menu from 'radix-ui/context-menu'
import * as Dropdown from 'radix-ui/dropdown-menu'
import { codexBotId } from '../../protocol/bots'
import { Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MENU_SURFACE_CLASS } from '@/components/ui/menu-surface'
import type { Entity } from '../../protocol'
import { explain } from './session-state'

export function IconButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="shrink-0 text-muted-foreground"
      onClick={onClick}
      title={label}
      aria-label={label}
    >
      {children}
    </Button>
  )
}

export type Action = {
  id?: string
  label: string
  icon?: ReactNode
  run: () => void
  disabled?: boolean
  destructive?: boolean
}
const item =
  'flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-settings-detail outline-none data-highlighted:bg-accent data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:size-3.5'
function contextItems(actions: Action[]) {
  return actions.map((action) => (
    <Menu.Item
      key={action.id ?? action.label}
      className={action.destructive ? `${item} text-destructive` : item}
      disabled={action.disabled}
      onSelect={action.run}
    >
      {action.icon}
      {action.label}
    </Menu.Item>
  ))
}

export function Actions({
  actions,
  groups,
  onOpenChange,
  children
}: {
  actions: Action[]
  groups?: { label: string; actions: Action[] }[]
  onOpenChange?: (open: boolean) => void
  children: ReactElement
}) {
  return (
    <Menu.Root onOpenChange={onOpenChange}>
      <Menu.Trigger asChild>{children}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className={`${MENU_SURFACE_CLASS} z-50 min-w-40 max-h-[var(--radix-context-menu-content-available-height)] overflow-y-auto`}
        >
          {contextItems(actions)}
          {groups?.map((group) => (
            <Menu.Group key={group.label} aria-label={group.label}>
              <Menu.Separator className="my-1 h-px bg-border" />
              <Menu.Label
                className="max-w-64 truncate px-2 py-1 text-2xs font-medium text-muted-foreground"
                title={group.label}
              >
                {group.label}
              </Menu.Label>
              {contextItems(group.actions)}
            </Menu.Group>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function More({
  label,
  icon,
  actions
}: {
  label: string
  icon: ReactNode
  actions: Action[]
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="shrink-0 text-muted-foreground"
          title={label}
          aria-label={label}
        >
          {icon}
        </Button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="end"
          sideOffset={6}
          className={`${MENU_SURFACE_CLASS} z-50 max-h-80 min-w-44 overflow-auto`}
        >
          {actions.map((a) => (
            <Dropdown.Item
              key={a.id ?? a.label}
              className={a.destructive ? `${item} text-destructive` : item}
              disabled={a.disabled}
              onSelect={a.run}
            >
              {a.icon}
              <span className="max-w-56 truncate">{a.label}</span>
            </Dropdown.Item>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  )
}

export type RenameTarget = { kind: Entity; id: string; title: string }
export type Rename = (target: RenameTarget) => void
export function renameAction(rename: Rename, kind: Entity, id: string, title: string) {
  return { label: '重命名', icon: <Pencil />, run: () => rename({ kind, id, title }) }
}

export function RenameDialog({
  target,
  onClose,
  refresh
}: {
  target: RenameTarget
  onClose: () => void
  refresh: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState(target.title)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  useEffect(() => {
    ref.current?.showModal()
    ref.current?.querySelector('input')?.select()
  }, [])
  async function save() {
    setPending(true)
    try {
      if (target.kind === 'session' && target.id === codexBotId) {
        await window.nexus.newChat('codex')
      }
      await window.nexus.rename(target.kind, target.id, title)
      refresh()
      onClose()
    } catch (reason) {
      setError(explain(reason))
      setPending(false)
    }
  }
  return (
    <dialog
      ref={ref}
      aria-label="重命名"
      onCancel={onClose}
      className="m-auto w-80 rounded-2xl bg-popover p-5 text-sm text-popover-foreground shadow-lg backdrop:bg-foreground/15"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <label className="font-medium">
          重命名
          {target.id === codexBotId
            ? ' Bot'
            : { project: '项目', workspace: '工作树', session: '会话' }[target.kind]}
          <input
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="my-4 h-9 w-full rounded-lg border border-border px-3 font-normal"
          />
        </label>
        {error && (
          <p role="alert" className="mb-2 text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" type="button" onClick={onClose}>
            取消
          </Button>
          <Button size="sm" type="submit" disabled={pending || !title.trim()}>
            保存
          </Button>
        </div>
      </form>
    </dialog>
  )
}

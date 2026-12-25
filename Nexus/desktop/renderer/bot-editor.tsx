import { useRef, useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { explain } from './session-state'
import { BotPicture } from './bot-picture'
import { botSettings, type BotSettings } from '../../protocol/bots'
export function BotEditor({
  id,
  close,
  created
}: {
  id?: string
  close: () => void
  created: (id: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [form, set] = useState<BotSettings>({
    name: '',
    avatar: '',
    instructions: ''
  })
  const [ready, enable] = useState(!id)
  const [pending, wait] = useState(false)
  const [error, fail] = useState('')
  useEffect(() => {
    const el = ref.current
    el?.showModal()
    if (id) {
      void window.nexus
        .bot({ kind: 'read', id })
        .then(({ settings }) => {
          if (settings) {
            set(settings)
            enable(true)
          }
        })
        .catch((e) => fail(explain(e)))
    }
    return () => el?.close()
  }, [id])
  async function save() {
    const settings = botSettings.safeParse(form)
    if (!settings.success) {
      fail('请填写名称，头像最多一个字符或表情。')
      return
    }
    wait(true)
    try {
      const result = await window.nexus.bot(
        id
          ? { kind: 'edit', id, settings: settings.data }
          : { kind: 'create', settings: settings.data }
      )
      created(result.id)
      close()
    } catch (e) {
      fail(explain(e))
      wait(false)
    }
  }
  return (
    <dialog
      ref={ref}
      aria-label={id ? '编辑 Bot' : '新建 Bot'}
      onCancel={(e) => {
        if (pending) {
          e.preventDefault()
        } else {
          close()
        }
      }}
      className="m-auto w-full max-w-md rounded-2xl bg-popover p-5 text-popover-foreground shadow-floating backdrop:bg-foreground/25"
    >
      <form
        className="space-y-4 text-xs"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready && !pending) {
            void save()
          }
        }}
      >
        <h2 className="text-sm font-semibold">{id ? '编辑 Bot' : '新建 Bot'}</h2>
        <fieldset disabled={!ready || pending} className="space-y-3">
          <div className="flex items-center gap-2">
            <BotPicture large session={{ title: form.name, botAvatar: form.avatar }} />
            <Input
              aria-label="Bot 名称"
              placeholder="名称"
              required
              maxLength={80}
              value={form.name}
              onChange={(e) => set({ ...form, name: e.target.value })}
            />
          </div>
          <div className="flex items-center gap-1">
            <Input
              aria-label="头像"
              className="w-20"
              placeholder="首字"
              maxLength={16}
              value={form.avatar}
              onChange={(e) => set({ ...form, avatar: e.target.value })}
            />
            {['🤖', '🐳', '🪐', '🦊', '🎨', '💡'].map((avatar) => (
              <Button
                key={avatar}
                type="button"
                size="icon-sm"
                variant={avatar === form.avatar ? 'secondary' : 'ghost'}
                onClick={() => set({ ...form, avatar })}
              >
                {avatar}
              </Button>
            ))}
          </div>
          <label className="block">
            角色指令
            <Textarea
              className="mt-2 min-h-32"
              maxLength={4000}
              value={form.instructions}
              placeholder="例如，作为代码审阅助手，优先指出潜在回归。"
              onChange={(e) => set({ ...form, instructions: e.target.value })}
            />
          </label>
          <label className="block">
            专属记忆
            <Textarea
              className="mt-2"
              maxLength={4000}
              placeholder="仅发送给专属会话的模型，不复制到项目评审"
              value={form.memory ?? ''}
              onChange={(e) => set({ ...form, memory: e.target.value })}
            />
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={!form.disabled}
              onChange={(e) => set({ ...form, disabled: !e.target.checked })}
            />
            启用 Bot
          </label>
          <p className="text-muted-foreground">指令随每轮消息发送。账户和模型在专属对话中选择。</p>
        </fieldset>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          {id && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!ready || pending}
              onClick={() => {
                wait(true)
                void window.nexus
                  .bot({
                    kind: 'create',
                    settings: {
                      ...form,
                      memory: '',
                      disabled: false,
                      name: `${form.name.slice(0, 76)} 副本`
                    }
                  })
                  .then(
                    (r) => {
                      created(r.id)
                      close()
                    },
                    (e) => {
                      fail(explain(e))
                      wait(false)
                    }
                  )
              }}
            >
              复制为新 Bot
            </Button>
          )}
          <Button disabled={pending} type="button" variant="ghost" size="sm" onClick={close}>
            取消
          </Button>
          <Button type="submit" size="sm" disabled={pending || !ready || !form.name.trim()}>
            {id ? '保存' : '创建并打开'}
          </Button>
        </div>
      </form>
    </dialog>
  )
}

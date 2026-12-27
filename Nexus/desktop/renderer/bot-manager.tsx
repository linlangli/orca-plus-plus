import { ToolSelection } from './tool-selection'
import { useState } from 'react'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ArrowUp, ArrowDown } from 'lucide-react'
import type { Session } from '../../protocol'
import { BotPicture } from './bot-picture'
import { ModelPicker, useRouting } from './model-picker'
import { busy } from './session-state'
function BotModel({ session }: { session: Session }) {
  const routing = useRouting(session, true)
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="max-w-36 truncate">{session.title}</span> · 模型
      <ModelPicker session={session} routing={routing} />
      {routing.error && <span role="alert">{routing.error}</span>}
    </div>
  )
}
export function BotManager({
  bots,
  close,
  edit,
  reorder,
  choose
}: {
  bots: Session[]
  close: () => void
  edit: (id?: string) => void
  reorder: (ids: string[]) => void
  choose: (id: string) => void
}) {
  const [query, search] = useState('')
  const [selected, select] = useState(bots[0]?.id)
  const bot = bots.find((b) => b.id === selected)
  function move(i: number, j: number) {
    const ids = bots.map((b) => b.id)
    ids.splice(j, 0, ...ids.splice(i, 1))
    reorder(ids)
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) {
          close()
        }
      }}
    >
      <DialogContent>
        <DialogTitle>管理 Bot</DialogTitle>
        <DialogDescription>
          置顶优先。项目评审沿用专属对话的账户、模型与推理等级。
        </DialogDescription>
        <div className="flex gap-2">
          <Input
            aria-label="查找 Bot"
            placeholder="查找 Bot"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <Button size="sm" onClick={() => edit()}>
            新建
          </Button>
        </div>
        <div className="max-h-[45vh] overflow-auto">
          {bots.map(
            (b, i) =>
              b.title.toLowerCase().includes(query.trim().toLowerCase()) && (
                <div key={b.id} className="flex items-center gap-1 py-1">
                  <Button
                    size="sm"
                    className="min-w-0 flex-1 justify-start"
                    variant={selected === b.id ? 'secondary' : 'ghost'}
                    onClick={() => select(b.id)}
                  >
                    <BotPicture session={b} />
                    <span className="truncate">{b.title}</span>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {b.botDisabled ? '停用' : busy(b) ? '执行中' : '空闲'}
                    </span>
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="上移"
                    disabled={!!query || !i}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="下移"
                    disabled={!!query || i === bots.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown />
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => edit(b.id)}>
                    编辑
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      close()
                      choose(b.id)
                    }}
                  >
                    对话
                  </Button>
                </div>
              )
          )}
        </div>
        {bot && <ToolSelection key={bot.id} bot={bot.id} />}
        {bot && <BotModel key={bot.id} session={bot} />}
      </DialogContent>
    </Dialog>
  )
}

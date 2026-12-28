import { modelTitle } from './model-label'
import { shortName } from './account-name'
import { useState } from 'react'
import {
  ChevronUp,
  ChevronDown,
  Pause,
  Trash2,
  Clock3,
  CornerDownRight,
  Paperclip,
  Pencil,
  Play,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Session } from '../../protocol'
import { citationLabel } from '../../protocol/citations'
import { editHold, revokedHold, type Delivery, type QueuedMessage } from '../../protocol/delivery'

type Props = {
  session: Session
  disabled: boolean
  local: boolean
  perform: (task: () => Promise<void>) => Promise<void>
}
type Editor = {
  item: QueuedMessage
  version: number
  resume: boolean
  prompt: string
  detach: boolean
}

export function MessageQueue({ session, disabled, local, perform }: Props) {
  const [edit, setEdit] = useState<Editor>()
  const { items, paused, version } = session.queue
  const [clearing, setClearing] = useState<number>()
  const confirming = clearing === version
  if (!items.length && !edit) {
    return null
  }
  const localRefs = !local && items.some((item) => item.citations.length || item.imageCount)
  const restricted = !local && (localRefs || paused === revokedHold)
  const hint =
    paused === revokedHold
      ? local
        ? '来源设备已撤权，请核对后继续'
        : '请在执行主机核对撤权消息'
      : localRefs
        ? '请在执行主机处理附件'
        : paused === editHold
          ? '队列已暂停'
          : (paused ?? '本轮结束后依次发送')
  const deliver = (action: Delivery) => window.nexus.deliver(session.id, action)
  const run = (action: Delivery) =>
    void perform(async () => {
      await deliver(action)
    })
  function start(item: QueuedMessage) {
    void perform(async () => {
      const next = paused ? version : await deliver({ kind: 'pause', version })
      setEdit({ item, version: next, resume: !paused, prompt: item.prompt, detach: false })
    })
  }
  const changed = edit && version > edit.version
  function finish(save: boolean) {
    if (!edit) {
      return
    }
    void perform(async () => {
      if (save) {
        await deliver({
          kind: 'update',
          id: edit.item.id,
          version: edit.version,
          prompt: edit.prompt,
          resume: edit.resume,
          detach: edit.detach
        })
      } else if (edit.resume && !changed) {
        await deliver({ kind: 'resume', version: edit.version })
      }
      setEdit(undefined)
    })
  }
  return (
    <section aria-label="消息队列" className="mb-2 space-y-1 px-1 text-xs text-muted-foreground">
      <div className="flex min-h-6 items-center gap-1.5">
        <Clock3 className="size-3.5 shrink-0" />
        <span className="shrink-0 tabular-nums">排队中 · {items.length}</span>
        {!edit && (
          <span className="ml-auto truncate" title={hint}>
            {hint}
          </span>
        )}
        {!edit &&
          !restricted &&
          (confirming ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 px-1.5 text-xs"
                disabled={disabled}
                onClick={() => setClearing(undefined)}
              >
                取消
              </Button>
              <Button
                size="sm"
                variant="destructive"
                className="h-6 px-1.5 text-xs"
                disabled={disabled}
                onClick={() => {
                  setClearing(undefined)
                  run({ kind: 'clear', version })
                }}
              >
                确认清空 {items.length} 条
              </Button>
            </>
          ) : (
            <>
              <Button
                size="icon-sm"
                variant="ghost"
                className="size-6"
                disabled={disabled}
                title="清空队列"
                aria-label="清空队列"
                onClick={() => setClearing(version)}
              >
                <Trash2 className="size-3.5" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={disabled}
                className="h-6 gap-1 px-1.5 text-xs text-foreground"
                onClick={() => run({ kind: paused ? 'resume' : 'pause', version })}
              >
                {paused ? <Play className="size-3" /> : <Pause className="size-3" />}
                {paused ? '继续队列' : '暂停队列'}
              </Button>
            </>
          ))}
      </div>
      {edit ? (
        <div className="space-y-1 rounded-lg bg-muted p-2">
          {edit.item.target && (
            <p className="truncate px-1 text-2xs">
              发往 {shortName(edit.item.target.account)} · {modelTitle(edit.item.target.model)} ·{' '}
              {edit.item.target.agent}
            </p>
          )}
          <Textarea
            aria-label="编辑排队消息"
            className="max-h-24 min-h-12 resize-none border-none text-foreground shadow-none md:text-settings-detail"
            autoFocus
            value={edit.prompt}
            maxLength={24000}
            disabled={disabled}
            onChange={(e) => setEdit({ ...edit, prompt: e.target.value })}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) {
                return
              }
              if (e.key === 'Escape') {
                finish(false)
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                if (!changed && edit.prompt.trim()) {
                  finish(true)
                }
              }
            }}
          />
          {changed && <p role="alert">队列已更新，请保留草稿并重新核对。</p>}
          <div className="flex items-center justify-end gap-1">
            {!!edit.item.citations.length && (
              <Button
                size="sm"
                variant="ghost"
                className="mr-auto h-6 text-xs"
                onClick={() => setEdit({ ...edit, detach: !edit.detach })}
              >
                <Paperclip />
                {edit.detach ? '保留引用' : '移除引用'}
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={disabled} onClick={() => finish(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={disabled || changed || !edit.prompt.trim()}
              onClick={() => finish(true)}
            >
              保存
            </Button>
          </div>
        </div>
      ) : (
        <ol className="scrollbar-sleek max-h-28 overflow-auto">
          {items.map((item, i) => {
            const { id, prompt, citations } = item
            return (
              <li key={id} className="queue-row relative flex h-7 items-center gap-1.5">
                <span className="w-3 shrink-0 text-center tabular-nums">{i + 1}</span>
                <button
                  className="min-w-0 flex-1 truncate text-left text-settings-detail text-foreground"
                  title={prompt}
                  disabled={disabled || restricted}
                  onClick={() => start(item)}
                >
                  {prompt}
                </button>
                {item.target && (
                  <span
                    className="max-w-[42%] truncate rounded bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground"
                    title={`${item.target.account} · ${item.target.model ?? '默认模型'} · ${item.target.agent}`}
                  >
                    {shortName(item.target.account)} · {modelTitle(item.target.model)}
                  </span>
                )}
                {item.imageCount && (
                  <span className="shrink-0 text-2xs">图片 × {item.imageCount}</span>
                )}
                {citations.length > 0 && (
                  <span
                    className="inline-flex items-center gap-1"
                    title={citations.map(citationLabel).join('、')}
                  >
                    <Paperclip className="size-3" />
                    {citations.length}
                  </span>
                )}
                {!restricted && (
                  <div className="queue-actions flex shrink-0 items-center gap-1">
                    {items.length > 1 &&
                      [i - 1, i + 1].map((to) => (
                        <Button
                          key={to}
                          size="icon-sm"
                          variant="ghost"
                          className="size-6"
                          disabled={disabled || to < 0 || to >= items.length}
                          aria-label={`${to < i ? '上移' : '下移'}第 ${i + 1} 条`}
                          onClick={() => run({ kind: 'move', version, id, to })}
                        >
                          {to < i ? (
                            <ChevronUp className="size-3.5" />
                          ) : (
                            <ChevronDown className="size-3.5" />
                          )}
                        </Button>
                      ))}
                    {!item.imageCount &&
                      !item.target?.different &&
                      session.canSteer &&
                      session.runId &&
                      session.status === 'running' &&
                      !paused && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 gap-1 px-1.5 text-xs"
                          aria-label={`将第 ${i + 1} 条立即补充`}
                          onClick={() =>
                            run({ kind: 'promote', id, version, runId: String(session.runId) })
                          }
                          disabled={disabled}
                        >
                          <CornerDownRight className="size-3.5" />
                          立即补充
                        </Button>
                      )}
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="size-6"
                      disabled={disabled}
                      aria-label={`编辑第 ${i + 1} 条`}
                      onClick={() => start(item)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="size-6"
                      disabled={disabled}
                      aria-label={`移除第 ${i + 1} 条`}
                      onClick={() => run({ kind: 'remove', id, version })}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

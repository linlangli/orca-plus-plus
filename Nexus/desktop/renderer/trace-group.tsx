import { Elapsed, CommandPreview, type Preview } from './command-preview'
import { Fragment, memo, useCallback, useId, useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronRight, CircleAlert, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  type Entry,
  type Trace,
  type OperationField,
  traceSummary,
  traceDetails,
  title,
  icons
} from './execution-trace'
import { CopyText } from './response-text'
import { createTextRowKey } from './text-row-key'

function showLatestOutput(node: HTMLPreElement | null) {
  if (node) {
    node.scrollTop = node.scrollHeight
  }
}

function TraceFields({ fields, details }: { fields: OperationField[]; details: string }) {
  const fieldKey = createTextRowKey()
  return (
    <div className="flex items-start gap-2 px-3 py-2 text-xs">
      <dl className="grid max-h-60 min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 overflow-auto leading-5 select-text">
        {fields.map(({ label, value }) => (
          <Fragment key={fieldKey(label)}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd
              className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${['工具', '文件', '来源', '参数', '定义', '返回'].includes(label) ? 'font-mono text-chat-code' : ''}`}
            >
              {value}
            </dd>
          </Fragment>
        ))}
      </dl>
      <CopyText label="复制操作详情" text={details} />
    </div>
  )
}

const TraceRow = memo(
  function TraceRow({
    items,
    summary,
    toggle,
    running,
    preview
  }: {
    items: Entry[]
    summary: ReturnType<typeof traceSummary>
    toggle: (value: boolean) => void
    running: boolean
    preview?: Preview
  }) {
    const [open, setOpen] = useState(false)
    const id = useId()
    const { Icon, target, verb, fields, failed, duration, declined, completed, status } = summary
    const dispatched = verb === '系统浏览器' && completed && !failed && !declined
    const details = open ? traceDetails(items, fields, status) : ''
    const output =
      open && verb === '执行命令' && status ? status.text.split('\n').slice(1).join('\n') : ''
    const decision = output && items.findLast((item) => item.type === 'decision')?.text
    const exit = status && title(status).match(/退出码 \S+/)?.[0]
    return (
      <div>
        <Button
          variant="ghost-inset"
          size="sm"
          className="h-8 w-full justify-start gap-2.5 rounded-none px-3 text-xs font-normal text-muted-foreground"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            toggle(true)
            setOpen(!open)
          }}
        >
          {running ? (
            <Loader2
              aria-label="执行中"
              className="size-3.5 animate-spin motion-reduce:animate-none"
            />
          ) : (
            <Icon className="size-3.5" />
          )}
          <span className={icons.has(verb) ? 'shrink-0' : 'truncate'}>{verb}</span>
          {target && (
            <span
              className={`truncate text-chat-code text-foreground ${summary.web ? '' : 'font-mono'}`}
            >
              {target}
            </span>
          )}
          {summary.extraQueries > 0 && (
            <span
              className="shrink-0 rounded bg-muted px-1.5 text-2xs tabular-nums"
              aria-label={`另有 ${summary.extraQueries} 个搜索词`}
            >
              +{summary.extraQueries}
            </span>
          )}
          <span className="ml-auto shrink-0 text-2xs tabular-nums">
            {failed && exit ? <span className="mr-2 text-destructive">{exit}</span> : null}
            {dispatched && (duration ? '请求已发送 · ' : '请求已发送')}
            {running && preview ? <Elapsed elapsed={preview.elapsed} /> : duration}
          </span>
          {declined ? (
            <span>已拒绝</span>
          ) : failed ? (
            <CircleAlert aria-label="执行失败" className="size-3.5 text-destructive" />
          ) : completed && !dispatched ? (
            <Check aria-label="完成" className="size-3.5 text-status-success" />
          ) : null}
          <ChevronDown
            className={`size-3.5 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          />
        </Button>
        {running && preview && <CommandPreview preview={preview} expanded={open} />}
        <section
          id={id}
          hidden={!open}
          className={`mx-3 mb-3 rounded-lg bg-background ${fields ? '' : 'border border-border'}`}
        >
          {open && fields && <TraceFields fields={fields} details={details} />}
          {open && !fields && (
            <>
              <div className="flex items-center gap-2 px-3 py-1 text-xs text-muted-foreground">
                {output ? '命令输出' : '操作详情'}
                {decision && <span className="truncate text-2xs">{decision}</span>}
                {output && exit && <span className="shrink-0 text-2xs">{exit}</span>}
                <div className="ml-auto">
                  <CopyText
                    label={output ? '复制命令输出' : '复制操作详情'}
                    text={output || details}
                  />
                </div>
              </div>
              <pre
                ref={output ? showLatestOutput : undefined}
                className="max-h-60 overflow-auto px-3 pb-2.5 font-mono text-chat-code leading-5 whitespace-pre-wrap break-all select-text"
              >
                {output || details}
              </pre>
              {output && (
                <details className="border-t border-border px-3 text-xs text-muted-foreground">
                  <summary className="cursor-pointer py-2">完整操作记录</summary>
                  <CopyText label="复制操作详情" text={details} />
                  <pre className="max-h-60 overflow-auto pb-2 font-mono leading-5 whitespace-pre-wrap break-all select-text">
                    {details}
                  </pre>
                </details>
              )}
            </>
          )}
        </section>
      </div>
    )
  },
  (a, b) =>
    a.running === b.running &&
    a.preview === b.preview &&
    a.items.length === b.items.length &&
    a.items.every((e, i) => e === b.items[i])
)

export function TraceGroup({
  trace,
  inspect,
  active,
  live,
  previews
}: {
  trace: Trace
  inspect: () => void
  active: boolean
  live: boolean
  previews?: Preview[]
}) {
  const [expanded, setExpanded] = useState<boolean>()
  const id = useId()
  const toggle = useCallback(
    (value: boolean) => {
      inspect()
      setExpanded(value)
    },
    [inspect]
  )
  const { steps } = trace
  const summaries = useMemo(() => steps.map(traceSummary), [steps])
  let failed = 0
  let declined = 0
  let commands = 0
  let searches = 0
  let pages = 0
  const running = summaries.map((summary, i) => {
    const items = steps[i]
    if (summary.failed) {
      failed++
    }
    if (summary.declined) {
      declined++
    }
    if (summary.verb === '执行命令') {
      commands++
    }
    if (summary.verb === '网页搜索') {
      searches++
    } else if (summary.web) {
      pages++
    }
    const pending = items[0].toolPhase === 'started' ? active : live && i === steps.length - 1
    return (
      pending &&
      !summary.status &&
      !summary.completed &&
      !summary.declined &&
      summary.verb !== '执行计划'
    )
  })
  const pending = running.filter(Boolean).length
  const open = expanded ?? (steps.length <= 3 || live || pending > 0)
  const label =
    commands + searches + pages === steps.length
      ? [
          commands && `${commands} 条命令`,
          searches && `${searches} 次网页搜索`,
          pages && `${pages} 次网页浏览`
        ]
          .filter(Boolean)
          .join(' · ')
      : `执行记录 · ${steps.length} 项`
  return (
    <section aria-label="执行记录" className="my-3 overflow-hidden rounded-lg bg-muted/50">
      {steps.length > 1 && (
        <Button
          variant="ghost-inset"
          size="sm"
          className="h-8 w-full justify-start gap-2 rounded-none px-3 text-xs font-normal text-muted-foreground"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => toggle(!open)}
        >
          <ChevronRight
            className={`size-3.5 transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}
          />
          <span className="mr-auto truncate">{label}</span>
          {pending > 0 && (
            <span className="flex shrink-0 items-center gap-1">
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
              {pending} 项执行中
            </span>
          )}
          {declined > 0 && <span className="shrink-0">{declined} 项已拒绝</span>}
          {failed > 0 && (
            <span className="flex shrink-0 items-center gap-1 text-destructive">
              <CircleAlert className="size-3.5" />
              {failed} 项失败
            </span>
          )}
        </Button>
      )}
      <div id={id} hidden={!open}>
        {(open || expanded !== undefined) &&
          steps.map((items, i) => (
            <TraceRow
              key={items[0].sequence}
              items={items}
              toggle={toggle}
              summary={summaries[i]}
              running={open && running[i]}
              preview={active ? previews?.find((p) => p.step === items[0].toolStep) : undefined}
            />
          ))}
      </div>
    </section>
  )
}

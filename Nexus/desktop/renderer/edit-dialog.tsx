import { useState, useRef, useEffect } from 'react'
import { FileDiff, RefreshCw, TriangleAlert, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ReviewTarget, EditReview, ReviewResult } from '../../protocol/edits'
import { DocumentText } from './file-panel'
import { explain } from './session-state'

const labels = { create: '新增', modify: '修改', delete: '删除' }
type Props = {
  target: ReviewTarget
  title: string
  remote?: string
  resolvedBy?: string
  onClose: () => void
  refresh: () => void
}
export function EditDialog({ target, title, remote, resolvedBy, onClose, refresh }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [review, setReview] = useState<EditReview>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ReviewResult>()
  const [revision, reload] = useState(0)
  const [replaceRevision, replace] = useState<number>()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  useEffect(() => {
    let live = true
    void window.nexus
      .review({ ...target, replaceRevision })
      .then((data) => {
        if (live) {
          setReview(data)
        }
      })
      .catch((reason) => {
        if (live) {
          setError(explain(reason))
        }
      })
    return () => {
      live = false
    }
  }, [target, revision, replaceRevision])
  function refreshPlan() {
    replace(undefined)
    setReview(undefined)
    setError('')
    reload((n) => n + 1)
  }
  async function save() {
    if (!review || busy || resolvedBy) {
      return
    }
    setBusy(true)
    try {
      const report = await window.nexus.confirm({ ...target, replaceRevision }, review.stamp)
      refresh()
      if (report.failed) {
        setResult(report)
      } else {
        onClose()
      }
    } catch (reason) {
      setError(explain(reason))
      refresh()
    } finally {
      setBusy(false)
    }
  }
  const blocked = review?.files.some((file) => file.conflict)
  async function keep() {
    if (!target.approvalId) {
      return
    }
    setBusy(true)
    try {
      await window.nexus.decide(target.approvalId, false)
      refresh()
      onClose()
    } catch (reason) {
      setError(explain(reason))
    } finally {
      setBusy(false)
    }
  }
  const removing = review?.files.some((f) => f.operation === 'delete')
  const verb = replaceRevision
    ? '确认替换该行'
    : !review
      ? '核对修改'
      : review.action === 'apply'
        ? `确认${labels[review.files[0].operation]}`
        : review.action === 'undo'
          ? '撤销本轮'
          : '重新应用'
  const resolved = !!resolvedBy && !busy && !result
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) {
          onClose()
        }
      }}
      aria-label="文件修改预览"
      className="m-auto w-full max-w-2xl overflow-hidden rounded-2xl bg-popover text-xs text-popover-foreground shadow-floating backdrop:bg-foreground/25"
    >
      <header className="flex items-center gap-2 px-5 pt-4 pb-3">
        <FileDiff className="size-4 shrink-0" />
        <h2 className="text-sm font-semibold">
          {resolved ? '审批结束' : blocked ? '写入冲突' : verb}
        </h2>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {remote && `远程 · ${remote} / `}
          {title}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={busy || !!result || resolved}
          aria-label="刷新预览"
          onClick={refreshPlan}
        >
          <RefreshCw />
        </Button>
        <Button variant="ghost" size="icon-sm" disabled={busy} aria-label="关闭" onClick={onClose}>
          <X />
        </Button>
      </header>
      <div className="max-h-[58vh] overflow-auto px-5 select-text">
        {!review && !error && !resolved && (
          <p className="py-4 text-muted-foreground">正在核对最新磁盘版本…</p>
        )}
        {review?.files.map((file) => (
          <section key={file.path} className="mb-3">
            <h3 className="mb-2 flex items-start gap-2 font-medium">
              <span
                className={
                  file.operation === 'delete'
                    ? 'shrink-0 text-destructive'
                    : 'shrink-0 text-muted-foreground'
                }
              >
                {labels[file.operation]}
              </span>
              <span className="font-mono break-all">{file.path}</span>
            </h3>
            {file.conflict && (
              <div role="alert" className="my-2 flex items-center gap-2 text-destructive">
                <TriangleAlert className="size-4" />
                {file.conflict}
              </div>
            )}
            {file.concurrent && (
              <details open={!!file.conflict} className="mb-2">
                <summary className="py-1 text-muted-foreground">
                  {file.lastWriter ? `最近写入会话 · ${file.lastWriter}` : '磁盘版本已改变'}
                  {!file.conflict && (replaceRevision ? ' · 将替换该行' : ' · 将保留无关改动')}
                </summary>
                <DocumentText diff content={file.concurrent} />
              </details>
            )}
            {!file.patch && !file.conflict && <p className="text-muted-foreground">空文件</p>}
            {file.patch && (
              <>
                {file.conflict && <span className="text-muted-foreground">原计划</span>}
                <DocumentText diff content={file.patch} />
              </>
            )}
          </section>
        ))}
        {error && !resolved && (
          <p role="alert" className="py-2 text-destructive">
            {error}
          </p>
        )}
        {result && (
          <div role="alert" className="space-y-2 py-3">
            <p>已完成 · {result.completed.join('、') || '无'}</p>
            <p className="text-destructive">需核对 · {result.failed}</p>
            <p>未处理 · {result.skipped.join('、') || '无'}</p>
          </div>
        )}
      </div>
      {resolved ? (
        <footer className="flex items-center justify-between px-5 py-4">
          <span role="status">{resolvedBy}</span>
          <Button size="sm" onClick={onClose}>
            知道了
          </Button>
        </footer>
      ) : (
        <footer className="flex items-center gap-2 px-5 py-4">
          <span className="mr-auto text-muted-foreground">
            {result
              ? '请先核对文件内容'
              : blocked
                ? '本次不会写入任何文件'
                : review
                  ? removing
                    ? '将从磁盘删除文件'
                    : `${review.files.length} 个文件 · 保存前再次检查版本`
                  : ''}
          </span>
          <Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>
            {target.approvalId ? '稍后处理' : '关闭'}
          </Button>
          {blocked && target.approvalId && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void keep()}>
              保留磁盘版本
            </Button>
          )}
          {error && !result ? (
            <Button size="sm" disabled={busy} onClick={refreshPlan}>
              重新核对
            </Button>
          ) : blocked && review?.files[0]?.replaceRevision ? (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => {
                setReview(undefined)
                replace(review.files[0].replaceRevision)
              }}
            >
              预览采用本会话
            </Button>
          ) : (
            !result && (
              <Button
                size="sm"
                variant={removing ? 'destructive' : 'default'}
                onClick={() => void save()}
                disabled={!review || busy || blocked}
              >
                {busy ? '保存中…' : verb}
              </Button>
            )
          )}
        </footer>
      )}
    </dialog>
  )
}

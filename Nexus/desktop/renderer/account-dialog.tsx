import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { ArrowUpRight, Check, CircleUserRound, LoaderCircle, ShieldCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { AccountAction, AccountState } from '../../protocol/account'

type Props = {
  onClose: () => void
  onChange: (state: AccountState) => void
  fromComposer: boolean
}

export function AccountDialog({ onClose, onChange, fromComposer }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sequence = useRef(0)
  const [state, setState] = useState<AccountState>()
  const [action, setAction] = useState<AccountAction>()
  const [error, setError] = useState('')
  const waiting = state?.status === 'pending'

  async function request(next: AccountAction, silent = false) {
    const ticket = ++sequence.current
    if (!silent) {
      setAction(next)
      setError('')
    }
    try {
      const result = await window.nexus.account(next)
      if (ticket === sequence.current) {
        if (
          !silent ||
          result.status !== 'pending' ||
          !waiting ||
          result.userCode !== state.userCode
        ) {
          setState(result)
          onChange(result)
          setError('')
        }
      }
    } catch (reason) {
      if (ticket === sequence.current) {
        setError(
          reason instanceof Error && reason.message.includes('请等待本机任务结束后再登录')
            ? '请等待本机任务结束后再登录。'
            : '主机没有响应，请刷新账户状态后重试。'
        )
      }
    } finally {
      if (ticket === sequence.current) {
        setAction(undefined)
      }
    }
  }

  const check = useEffectEvent((silent = false) => request('status', silent))
  const invalidate = useEffectEvent(() => {
    sequence.current++
  })
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    void check()
    return () => {
      invalidate()
      element?.close()
    }
  }, [])
  useEffect(() => {
    if (!waiting || action) {
      return
    }
    let active = true
    let timer: number
    async function refresh() {
      await check(true)
      if (active) {
        timer = window.setTimeout(() => void refresh(), 1500)
      }
    }
    timer = window.setTimeout(() => void refresh(), 1500)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [waiting, action])

  function close() {
    if (action === 'cancel') {
      return
    }
    if (waiting || action === 'login') {
      void request('cancel').then(onClose)
    } else {
      onClose()
    }
  }
  async function open() {
    setError('')
    try {
      await window.nexus.openLogin()
    } catch {
      setError('未能打开官方授权页，请检查浏览器或刷新账户状态。')
    }
  }

  const connected = state?.status === 'signedIn' || state?.status === 'external'
  return (
    <dialog
      ref={dialog}
      aria-labelledby="account-title"
      className="fixed inset-0 m-auto w-full max-w-sm rounded-2xl bg-popover p-5 text-xs leading-5 text-popover-foreground shadow-floating backdrop:bg-foreground/25"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header className="flex items-center gap-2">
        <CircleUserRound className="size-4" />
        <h2 id="account-title" className="flex-1 text-sm font-semibold">
          账户管理
        </h2>
        <Button
          variant="ghost-muted"
          size="icon-sm"
          aria-label={waiting ? '取消授权并关闭' : '关闭'}
          onClick={close}
        >
          <X />
        </Button>
      </header>
      <div className="my-4 flex items-center gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
          <ShieldCheck className="size-5 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-settings-detail font-medium" title={state?.label}>
            {state?.label ?? 'Codex'}
          </p>
          <p className="truncate text-muted-foreground">
            本机 · {state?.status === 'signedIn' ? state.detail : 'Codex'}
          </p>
        </div>
        <span role="status" className="flex items-center gap-1 text-muted-foreground">
          {action && <LoaderCircle className="size-3 animate-spin motion-reduce:animate-none" />}
          {!action && connected && <Check className="size-3.5 text-status-success" />}
          {action === 'login'
            ? '获取登录码'
            : action === 'cancel'
              ? '正在取消'
              : action
                ? '正在检查'
                : connected
                  ? '已连接'
                  : null}
        </span>
      </div>
      {waiting ? (
        <>
          <p>在官方授权页输入一次性登录码，完成后会自动检查账户。</p>
          <p
            className="my-3 select-all rounded-lg bg-muted py-2.5 text-center font-mono text-lg font-semibold tracking-wider"
            aria-label="一次性登录码"
          >
            {state.userCode}
          </p>
          <p className="text-muted-foreground">
            仅在 auth.openai.com 使用，勿向他人分享。关闭会取消本次授权。
          </p>
        </>
      ) : (
        <p className="text-muted-foreground">
          {connected && fromComposer
            ? '草稿已保留，返回会话后再发送。'
            : state?.status === 'external' || state?.status === 'unavailable'
              ? state.detail
              : '此主机的 Chats 和项目会话共用一个 Nexus 专用 Codex 身份。'}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-destructive">
          {error}
        </p>
      )}
      <footer className="mt-5 flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={!!action}
          onClick={() => void request('status')}
        >
          刷新
        </Button>
        {waiting ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={!!action}
              onClick={() => void request('cancel')}
            >
              取消授权
            </Button>
            <Button size="sm" disabled={!!action} onClick={() => void open()}>
              打开官方授权页
              <ArrowUpRight />
            </Button>
          </>
        ) : (
          <>
            {connected && (
              <Button size="sm" disabled={!!action} onClick={close}>
                {fromComposer ? '返回会话' : '完成'}
              </Button>
            )}
            {state?.status === 'signedOut' && (
              <Button size="sm" disabled={!!action} onClick={() => void request('login')}>
                使用 ChatGPT 登录
              </Button>
            )}
          </>
        )}
      </footer>
    </dialog>
  )
}

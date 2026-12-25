import { AccountRow } from './account-row'
import type { useAccountData } from './account-data'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { ArrowUpRight, CircleUserRound, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { AccountAction } from '../../protocol/account'

type Props = {
  onClose: () => void
  data: ReturnType<typeof useAccountData>
  fromComposer: boolean
}

export function AccountDialog({ onClose, data, fromComposer }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sequence = useRef(0)
  const {
    accounts: { usage: state, secondary },
    refresh,
    pending,
    failed,
    update
  } = data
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
          update(result)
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

  const check = useEffectEvent(() => request('status', true))
  const invalidate = useEffectEvent(() => {
    sequence.current++
  })
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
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
      await check()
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
      className="fixed inset-0 m-auto w-full max-w-sm rounded-2xl bg-popover p-5 text-xs leading-5 text-popover-foreground shadow-floating backdrop:bg-black/50 backdrop:backdrop-blur-[3px]"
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
          aria-label="刷新账户"
          title="刷新账户"
          disabled={pending || !!action}
          onClick={() => {
            setError('')
            if (waiting) {
              void request('status')
            } else {
              refresh()
            }
          }}
        >
          <RefreshCw
            className={
              pending || action === 'status' ? 'animate-spin motion-reduce:animate-none' : ''
            }
          />
        </Button>
        <Button
          variant="ghost-muted"
          size="icon-sm"
          aria-label={waiting ? '取消授权并关闭' : '关闭'}
          onClick={close}
        >
          <X />
        </Button>
      </header>
      <div className="my-3 divide-y divide-border">
        <AccountRow
          stale={data.stale.includes('usage')}
          source="个人"
          state={state}
          action={action}
        />
        {secondary && secondary.status !== 'signedOut' && (
          <AccountRow stale={data.stale.includes('secondary')} source="托管" state={secondary} />
        )}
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
              : '新会话可在输入框选择账户。已有对话绑定原账户。'}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-destructive">
          {error}
        </p>
      )}
      {failed && (
        <p role="status" className="mt-2 text-status-warning-foreground">
          部分账户未能更新，请稍后刷新。
        </p>
      )}
      {(waiting || state?.status === 'signedOut') && (
        <footer className="mt-5 flex justify-end gap-2">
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
            <Button size="sm" disabled={!!action} onClick={() => void request('login')}>
              使用 ChatGPT 登录
            </Button>
          )}
        </footer>
      )}
    </dialog>
  )
}

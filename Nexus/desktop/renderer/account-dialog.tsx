import { ProfileForm } from './profile-form'
import { sourceOf, type ProfileInfo } from '../../protocol/profiles'
import { AccountRow } from './account-row'
import type { useAccountData } from './account-data'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  Plus,
  Pencil,
  EyeOff,
  Eye,
  ArrowUpRight,
  CircleUserRound,
  RefreshCw,
  X
} from 'lucide-react'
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
  const { profiles, refresh, pending, failed, update } = data
  const [active, setActive] = useState('default')
  const [form, setForm] = useState<ProfileInfo | 'add'>()
  const [hidden, setHidden] = useState(false)
  const state = data.accounts[sourceOf(active)]
  const [action, setAction] = useState<AccountAction>()
  const [error, setError] = useState('')
  const waiting = state?.status === 'pending'

  async function request(next: AccountAction, silent = false, id = active) {
    const ticket = ++sequence.current
    if (!silent) {
      setAction(next)
      setError('')
    }
    try {
      const result = await window.nexus.account(next, id)
      if (ticket === sequence.current) {
        if (
          !silent ||
          result.status !== 'pending' ||
          !waiting ||
          result.userCode !== state.userCode
        ) {
          update(result, sourceOf(id))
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
      await window.nexus.openLogin(active)
    } catch {
      setError('未能打开官方授权页，请检查浏览器或刷新账户状态。')
    }
  }

  const connected = state?.status === 'signedIn' || state?.status === 'external'
  return (
    <dialog
      ref={dialog}
      aria-labelledby="account-title"
      className="fixed inset-0 m-auto w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl bg-popover p-5 text-xs leading-5 text-popover-foreground shadow-floating backdrop:bg-black/50 backdrop:backdrop-blur-[3px]"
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
          aria-label="添加账户"
          title="添加账户"
          disabled={!!action || waiting || !!form}
          onClick={() => setForm('add')}
        >
          <Plus />
        </Button>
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
      {form ? (
        <ProfileForm
          profile={form === 'add' ? undefined : form}
          close={() => setForm(undefined)}
          save={async (a) => {
            const list = await data.manage(a)
            setForm(undefined)
            if (a.kind === 'add') {
              const id = list.at(-1)?.id
              if (!id) {
                throw new Error('未找到新增账户')
              }
              setActive(id)
              await request('login', false, id)
            }
          }}
        />
      ) : (
        <>
          <div className="my-3 divide-y divide-border">
            {!profiles.length && <p className="py-2 text-muted-foreground">正在读取账户…</p>}
            {profiles
              .filter((p) => hidden || !p.archived)
              .map((p) => {
                const source = sourceOf(p.id)
                const account = data.accounts[source]
                return (
                  <div key={p.id} className="group flex items-center gap-1">
                    <AccountRow
                      source={p.name}
                      state={account}
                      stale={data.stale.includes(source)}
                      action={p.id === active ? action : undefined}
                    />
                    {(account?.status === 'signedOut' ||
                      (account?.status === 'unavailable' && p.provider === 'chatgpt')) &&
                      !p.archived && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={waiting || !!action}
                          onClick={() => {
                            setActive(p.id)
                            void request('login', false, p.id)
                          }}
                        >
                          登录
                        </Button>
                      )}
                    <Button
                      size="icon-sm"
                      variant="ghost-muted"
                      title={p.provider === 'chatgpt' ? '重命名' : '编辑账户'}
                      aria-label={(p.provider === 'chatgpt' ? '重命名 ' : '编辑账户 ') + p.name}
                      disabled={waiting || !!action}
                      onClick={() => setForm(p)}
                    >
                      <Pencil />
                    </Button>
                    {p.id !== 'default' ? (
                      <Button
                        size="icon-sm"
                        variant="ghost-muted"
                        disabled={waiting || !!action}
                        title={p.archived ? '恢复账户' : '在新会话中隐藏，保留旧会话'}
                        aria-label={(p.archived ? '恢复 ' : '隐藏 ') + p.name}
                        onClick={() =>
                          void data
                            .manage({ kind: 'archive', id: p.id, archived: !p.archived })
                            .catch(() => setError('更新失败，请重试'))
                        }
                      >
                        {p.archived ? <Eye /> : <EyeOff />}
                      </Button>
                    ) : (
                      <span className="size-7" />
                    )}
                  </div>
                )
              })}
          </div>
          {profiles.some((p) => p.archived) && (
            <Button size="sm" variant="ghost" onClick={() => setHidden(!hidden)}>
              {hidden ? '收起隐藏账户' : '显示隐藏账户'}
            </Button>
          )}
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
          {waiting && (
            <footer className="mt-5 flex justify-end gap-2">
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
            </footer>
          )}
        </>
      )}
    </dialog>
  )
}

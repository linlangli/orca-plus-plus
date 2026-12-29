import { shortName } from './account-name'
import { ImportResult } from './import-result'
import { useOrcaImport } from './orca-import'
import { AccountNetwork } from './account-network'
import { AccountAuthorization } from './account-authorization'
import { explain } from './session-state'
import { DeleteProfileConfirmation } from './delete-profile-confirmation'
import { ProfileForm } from './profile-form'
import { sourceOf, type ProfileInfo } from '../../protocol/profiles'
import { AccountRow, accountGrid } from './account-row'
import type { useAccountData } from './account-data'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Plus, ArrowUpRight, CircleUserRound, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isLogin, isCodexBrowserUrl, type AccountAction } from '../../protocol/account'

type Props = {
  onClose: () => void
  data: ReturnType<typeof useAccountData>
  fromComposer: boolean
}

export function AccountDialog({ onClose, data, fromComposer }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sequence = useRef(0)
  const { profiles, refresh, pending, failed, update } = data
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [active, setActive] = useState('default')
  const [preset, setPreset] = useState<{ name: string; endpoint: string }>()
  const [form, setForm] = useState<ProfileInfo | 'add'>()
  const state = data.accounts[sourceOf(active)]
  const [action, setAction] = useState<AccountAction>()
  const [error, setError] = useState('')
  const { importing, summary, pendingRelays, setSummary, importAccounts } = useOrcaImport(
    data,
    setError,
    () => setForm(undefined)
  )
  const waiting = state?.status === 'pending'
  const claude = waiting && !state.url
  const google = waiting && !claude && !state.userCode && !isCodexBrowserUrl(state.url)
  const [authorized, setAuthorized] = useState(false)
  const [answer, setAnswer] = useState('')

  async function request(next: AccountAction, silent = false, id = active, code?: string) {
    if (isLogin(next) || next === 'cancel') {
      setAnswer('')
      setAuthorized(false)
    }
    const ticket = ++sequence.current
    if (!silent) {
      setAction(next)
      setError('')
    }
    try {
      const result = await window.nexus.account(next, id, code)
      if (ticket === sequence.current) {
        if (
          !silent ||
          result.status !== 'pending' ||
          !waiting ||
          result.userCode !== state.userCode
        ) {
          update(result, sourceOf(id))
          if (next === 'login' && result.status === 'pending' && isCodexBrowserUrl(result.url)) {
            await open(id)
          }
          setAuthorized(waiting && next === 'status' && result.status === 'signedIn')
          setError(
            result.status === 'unavailable' && (isLogin(next) || waiting)
              ? (result.detail ?? '授权失败，请重试。')
              : ''
          )
        }
      }
    } catch (reason) {
      if (ticket === sequence.current) {
        setError(
          reason instanceof Error && reason.message.includes('请等待本机任务结束后再登录')
            ? '请等待本机任务结束后再登录。'
            : code
              ? '未能完成授权，请核对授权码或重新登录。'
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
    if (deleting) {
      return
    }
    if (confirmDelete) {
      setConfirmDelete(false)
      setError('')
      return
    }
    if (action === 'cancel') {
      return
    }
    if (waiting || isLogin(action)) {
      void request('cancel').then(onClose)
    } else {
      onClose()
    }
  }
  async function open(id = active) {
    setError('')
    try {
      await window.nexus.openLogin(id)
    } catch {
      setError('未能打开官方授权页，请检查浏览器或刷新账户状态。')
    }
  }

  const note =
    fromComposer && (state?.status === 'signedIn' || state?.status === 'external')
      ? '草稿已保留，返回会话后再发送。'
      : state?.status === 'unavailable'
        ? state.detail
        : undefined
  return (
    <dialog
      ref={dialog}
      aria-labelledby="account-title"
      className={`fixed inset-0 m-auto w-[95vw] ${form ? 'max-w-md' : 'max-w-[560px]'} max-h-[85vh] overflow-y-auto rounded-2xl bg-popover p-5 text-xs leading-5 text-popover-foreground shadow-floating backdrop:bg-black/50 backdrop:backdrop-blur-[3px]`}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header className="flex items-center gap-2">
        <CircleUserRound className="size-5" />
        <h2 id="account-title" className="flex-1 text-sm font-semibold">
          {form === 'add' ? '添加账户' : form ? '编辑账户' : '账户管理'}
        </h2>
        {!form && (
          <>
            <Button
              size="sm"
              variant="ghost-muted"
              title="导入 Orca 托管账户、系统默认 ChatGPT 登录和中转站，跳过已有账户"
              disabled={importing || !!action || waiting}
              onClick={() => void importAccounts()}
            >
              {importing ? '导入中…' : '从 Orca 导入'}
            </Button>
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label="添加账户"
              title="添加账户"
              disabled={!!action || waiting}
              onClick={() => {
                setPreset(undefined)
                setForm('add')
              }}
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
          </>
        )}
        <Button
          variant="ghost-muted"
          size="icon-sm"
          aria-label={waiting ? '取消授权并关闭' : '关闭'}
          onClick={close}
        >
          <X />
        </Button>
      </header>
      {summary && !form && (
        <ImportResult
          pending={pendingRelays}
          summary={summary}
          select={(r) => {
            setPreset(r)
            setForm('add')
          }}
        />
      )}
      {form ? (
        <div hidden={confirmDelete}>
          {form !== 'add' && form.provider === 'chatgpt' && !form.disabled && !waiting && (
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              disabled={importing || pending || !!action}
              onClick={() => void importAccounts(form.id)}
            >
              {importing ? '正在更新…' : '从 Orca 更新登录'}
            </Button>
          )}
          <ProfileForm
            pending={pending}
            remove={
              form !== 'add' && form.id !== 'default'
                ? () => {
                    setError('')
                    setConfirmDelete(true)
                  }
                : undefined
            }
            preset={form === 'add' ? preset : undefined}
            profile={form === 'add' ? undefined : form}
            account={state}
            authorized={authorized && form !== 'add'}
            authorizing={waiting || !!action}
            login={(mode) => void request(mode)}
            close={() => {
              setError('')
              setForm(undefined)
            }}
            save={async (a, mode = 'login') => {
              const list = await data.manage(a)
              setSummary('')
              setForm(undefined)
              if (a.kind === 'add' && !a.key) {
                const id = list.at(-1)?.id
                if (!id) {
                  throw new Error('未找到新增账户')
                }
                setActive(id)
                await request(mode, false, id)
              }
            }}
          />
        </div>
      ) : (
        <div className="my-3 space-y-1">
          <div className={`${accountGrid} pt-1 text-muted-foreground`}>
            <span>账户名称</span>
            <span>类型</span>
            <span>剩余额度</span>
          </div>
          {!profiles.length && <p className="py-2 text-muted-foreground">正在读取账户…</p>}
          {profiles.map((profile) => (
            <AccountRow
              preferred={profile.id === data.preferred}
              key={profile.id}
              profile={profile}
              state={data.accounts[sourceOf(profile.id)]}
              stale={data.stale.includes(sourceOf(profile.id))}
              action={profile.id === active ? action : undefined}
              disabled={waiting || !!action}
              edit={() => {
                setError('')
                setAuthorized(false)
                setSummary('')
                setActive(profile.id)
                setForm(profile)
              }}
            />
          ))}
        </div>
      )}
      {!form && !waiting && <AccountNetwork onSave={() => data.manage({ kind: 'list' })} />}
      {confirmDelete && form && form !== 'add' && form.id !== 'default' && (
        <DeleteProfileConfirmation
          profile={form.id}
          name={shortName(form.name)}
          deleting={deleting}
          cancel={close}
          confirm={async () => {
            setError('')
            setDeleting(true)
            try {
              await data.manage({ kind: 'delete', id: form.id })
              setActive('default')
              setForm(undefined)
              setConfirmDelete(false)
            } catch (reason) {
              setError(explain(reason))
            } finally {
              setDeleting(false)
            }
          }}
        />
      )}
      {isLogin(action) && (
        <p role="status" className="mt-3 text-muted-foreground">
          正在启动授权…
        </p>
      )}
      {waiting ? (
        <AccountAuthorization state={state} answer={answer} setAnswer={setAnswer} />
      ) : (
        !form && note && <p className="mt-2 text-muted-foreground">{note}</p>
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
          {!claude && (
            <Button size="sm" disabled={!!action} onClick={() => void open()}>
              打开官方授权页
              <ArrowUpRight />
            </Button>
          )}
          {google && (
            <Button
              size="sm"
              disabled={!answer.trim() || !!action}
              onClick={() => {
                void request('status', false, active, answer)
                setAnswer('')
              }}
            >
              完成登录
            </Button>
          )}
        </footer>
      )}
    </dialog>
  )
}

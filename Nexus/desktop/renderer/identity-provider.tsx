import {
  createContext,
  useContext,
  useMemo,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { Fingerprint, KeyRound, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { avatars, type Identity, type IdentityAction } from '../../protocol/identity'
import { explain } from './session-state'

type Page = 'edit' | 'password'
const Context = createContext<{ user: Identity; show: (page: Page) => void } | null>(null)
export function useIdentity() {
  const identity = useContext(Context)
  if (!identity) {
    throw new Error('未初始化 Nexus 账户')
  }
  return identity
}
export function initial(name: string) {
  return (
    new Intl.Segmenter().segment(name.trim()).containing(0)?.segment.toUpperCase() || (
      <UserRound className="size-4" />
    )
  )
}

export function IdentityProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Identity | null>()
  const [page, show] = useState<Page>()
  const [error, setError] = useState('')
  function load() {
    setError('')
    window.nexus
      .identity({ kind: 'read' })
      .then(setUser)
      .catch((e) => setError(explain(e)))
  }
  useEffect(load, [])
  const context = useMemo(() => (user ? { user, show } : null), [user])
  function saved(next: Identity) {
    setUser(next)
    show(undefined)
  }
  if (!user) {
    return (
      <main className="relative grid h-screen place-items-center overflow-auto p-8">
        <div className="window-bar absolute inset-x-0 top-0 h-10" />
        {user === null ? (
          <div className="w-full max-w-sm rounded-2xl border border-border bg-popover p-6 shadow-floating">
            <IdentityForm saved={saved} kind="create" />
          </div>
        ) : (
          error && (
            <div className="space-y-4 text-center text-sm">
              <p>{error}</p>
              <Button onClick={load}>重试</Button>
            </div>
          )
        )}
      </main>
    )
  }
  return (
    <Context.Provider value={context}>
      {children}
      {page && <IdentityForm user={user} kind={page} saved={saved} close={() => show(undefined)} />}
    </Context.Provider>
  )
}

function IdentityForm({
  user,
  kind,
  saved,
  close
}: {
  user?: Identity
  kind: Page | 'create'
  saved: (user: Identity) => void
  close?: () => void
}) {
  const [name, setName] = useState(user?.name ?? '')
  const [avatar, select] = useState(user?.avatar ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  const creating = kind === 'create'
  const passwordOnly = kind === 'password'
  async function submit(form: HTMLFormElement) {
    if (busy) {
      return
    }
    const fields = new FormData(form)
    const password = String(fields.get('password') ?? '')
    if (!passwordOnly && !name.trim()) {
      return setError('请输入用户名称。')
    }
    if (kind !== 'edit' && (password.length < 8 || !password.trim())) {
      return setError('密码至少需要 8 个字符，不能全为空格。')
    }
    if (kind !== 'edit' && password !== fields.get('confirm')) {
      return setError('两次输入的密码不一致。')
    }
    const action: IdentityAction = passwordOnly
      ? { kind, password, current: String(fields.get('current')) }
      : creating
        ? { kind, name, avatar, password }
        : { kind, name, avatar }
    setBusy(true)
    try {
      const next = await window.nexus.identity(action)
      if (next) {
        saved(next)
      }
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }
  const form = (
    <form
      className="space-y-5 text-sm"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(e.currentTarget)
      }}
      onChange={() => setError('')}
    >
      <header className="space-y-2">
        <h1 id="identity-title" className="flex items-center gap-2 text-lg font-semibold">
          {creating ? (
            <>
              <Fingerprint />
              创建 Nexus 账户
            </>
          ) : passwordOnly ? (
            <>
              <KeyRound className="size-5" />
              设置
            </>
          ) : (
            <>
              <UserRound className="size-5" />
              个人资料
            </>
          )}
        </h1>
        {creating ? (
          <p className="text-xs leading-5 text-muted-foreground">
            资料仅保存在这台电脑上。创建后自动分配 UID，之后打开 Nexus 会直接进入工作台。
          </p>
        ) : (
          <p className="select-text font-mono text-xs text-muted-foreground">UID {user?.uid}</p>
        )}
      </header>
      {!passwordOnly && (
        <>
          <label className="block space-y-2">
            <span>用户名称</span>
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary font-medium text-secondary-foreground">
                {avatar || initial(name)}
              </span>
              <Input
                name="name"
                required
                maxLength={32}
                autoComplete="username"
                placeholder="输入你的名称"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          </label>
          {!creating && (
            <fieldset className="flex gap-2">
              <legend className="mb-2">头像</legend>
              {avatars.map((a) => (
                <Button
                  key={a}
                  type="button"
                  variant={a === avatar ? 'secondary' : 'ghost'}
                  size="icon"
                  aria-pressed={a === avatar}
                  aria-label={a || '使用名称首字'}
                  onClick={() => select(a)}
                >
                  {a || initial(name)}
                </Button>
              ))}
            </fieldset>
          )}
        </>
      )}
      {passwordOnly && (
        <label className="block space-y-2">
          <span>当前密码</span>
          <Input
            type="password"
            required
            maxLength={256}
            name="current"
            autoComplete="current-password"
          />
        </label>
      )}
      {kind !== 'edit' && (
        <>
          <label className="block space-y-2">
            <span>{creating ? '设置密码' : '新密码'}</span>
            <Input
              type="password"
              required
              maxLength={256}
              autoComplete="new-password"
              name="password"
              placeholder="至少 8 个字符"
            />
          </label>
          <label className="block space-y-2">
            <span>确认密码</span>
            <Input
              type="password"
              required
              maxLength={256}
              autoComplete="new-password"
              name="confirm"
              placeholder="再次输入密码"
            />
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <footer className="flex justify-end gap-2">
        {close && (
          <Button type="button" variant="ghost" disabled={busy} onClick={close}>
            取消
          </Button>
        )}
        <Button className={creating ? 'w-full' : ''} type="submit" disabled={busy}>
          {busy ? '正在保存…' : creating ? '创建并进入 Nexus' : passwordOnly ? '修改密码' : '保存'}
        </Button>
      </footer>
    </form>
  )
  return creating ? (
    form
  ) : (
    <dialog
      ref={ref}
      aria-labelledby="identity-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) {
          close?.()
        }
      }}
      className="fixed inset-0 m-auto w-full max-w-sm rounded-2xl bg-popover p-6 text-popover-foreground shadow-floating backdrop:bg-black/50"
    >
      {form}
    </dialog>
  )
}

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import {
  codexRelayBaseUrl,
  type CodexRelay,
  type CodexRelayAction
} from '../../../../../../shared/agent-accounts/codex/codex-relay'

const changed = 'orca:codex-relays-changed'

export function useCodexRelays() {
  const [relays, setRelays] = useState<CodexRelay[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const api = window.api?.codexAccounts?.relays
    if (!api) {
      return
    }
    let version = 0
    const refresh = async () => {
      const request = ++version
      try {
        const rows = await api({ type: 'list' })
        if (request === version) {
          setRelays(rows)
          setFailed(false)
        }
      } catch {
        if (request === version) {
          setFailed(true)
          setRelays([])
        }
      }
    }
    void refresh()
    window.addEventListener(changed, refresh)
    window.addEventListener('focus', refresh)
    return () => {
      version++
      window.removeEventListener(changed, refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return { relays, failed }
}

export function CodexRelayManager({
  open,
  onOpenChange
}: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const t = useTranslate()
  if (!window.api?.codexAccounts?.relays) {
    return null
  }
  const title = t('chatAccount.manage', 'Manage Codex relays')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open === undefined && (
        <DialogTrigger asChild>
          <Button variant="outline" size="sm">
            {title}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {t(
              'chatAccount.hint',
              'Use a Responses API endpoint that supports your selected model. Choose a relay from the account menu in a local Codex chat.'
            )}
          </DialogDescription>
        </DialogHeader>
        <RelayList />
      </DialogContent>
    </Dialog>
  )
}

function RelayList() {
  const t = useTranslate()
  const { relays, failed } = useCodexRelays()
  const [draft, setDraft] = useState<CodexRelay | null>(null)
  const [removing, setRemoving] = useState<CodexRelay | null>(null)
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const reset = () => {
    setDraft(null)
    setRemoving(null)
    setKey('')
    setError('')
  }
  const mutate = async (action: CodexRelayAction) => {
    const api = window.api.codexAccounts.relays
    if (!api || busy) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await api(action)
      reset()
      window.dispatchEvent(new Event(changed))
      await useAppStore.getState().fetchSettings()
    } catch (reason) {
      setError(
        String(reason).includes('secure storage unavailable')
          ? t(
              'chatAccount.locked',
              'Secure storage is unavailable. Unlock your system keychain and try again.'
            )
          : t(
              'chatAccount.error',
              'Could not update the relay. Check the name, address and API key.'
            )
      )
    } finally {
      setBusy(false)
    }
  }
  const cancel = (
    <Button type="button" variant="outline" disabled={busy} onClick={reset}>
      {t('chatAccount.cancel', 'Cancel')}
    </Button>
  )
  const remove = t('chatAccount.remove', 'Delete')
  const add = t('chatAccount.add', 'Add relay')
  const message = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  )
  if (removing) {
    return (
      <>
        <p className="text-sm break-words">
          {t(
            'chatAccount.confirm',
            'Delete {{name}}? Chats using it will need a new account before the next message.',
            { name: removing.name }
          )}
        </p>
        {message}
        <DialogFooter>
          {cancel}
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() => void mutate({ type: 'remove', id: removing.id })}
          >
            {remove}
          </Button>
        </DialogFooter>
      </>
    )
  }
  if (draft) {
    const baseUrl = codexRelayBaseUrl(draft.baseUrl)
    const needsKey = !draft.id || relays.find((row) => row.id === draft.id)?.baseUrl !== baseUrl
    return (
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!baseUrl) {
            setError(
              t(
                'chatAccount.invalidUrl',
                'Use HTTPS or local HTTP without credentials, query parameters or fragments.'
              )
            )
            return
          }
          if (
            relays.some(
              (row) =>
                row.id !== draft.id && row.name.toLowerCase() === draft.name.trim().toLowerCase()
            )
          ) {
            setError(t('chatAccount.duplicate', 'Choose a different relay name.'))
            return
          }
          void mutate({
            type: 'save',
            id: draft.id || undefined,
            name: draft.name,
            baseUrl,
            apiKey: key
          })
        }}
      >
        <Label className="grid">
          {t('chatAccount.name', 'Relay name')}
          <Input
            required
            maxLength={64}
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </Label>
        <Label className="grid">
          {t('chatAccount.url', 'Base URL')}
          <Input
            required
            type="url"
            autoComplete="off"
            placeholder={t('chatAccount.example', 'https://example.com/v1')}
            value={draft.baseUrl}
            onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
          />
        </Label>
        <Label className="grid">
          {t('chatAccount.key', 'API key')}
          <Input
            type="password"
            autoComplete="new-password"
            required={needsKey}
            value={key}
            placeholder={
              needsKey ? '' : t('chatAccount.keep', 'Leave blank to keep your saved key')
            }
            onChange={(event) => setKey(event.target.value)}
          />
        </Label>
        <p className="text-xs text-muted-foreground">
          {t(
            'chatAccount.privacy',
            'Keys are encrypted locally. Changing the URL requires a new key and affects every chat using this relay.'
          )}
        </p>
        {message}
        <DialogFooter>
          {cancel}
          <Button type="submit" disabled={busy || !draft.name.trim() || (needsKey && !key.trim())}>
            {t('chatAccount.save', 'Save')}
          </Button>
        </DialogFooter>
      </form>
    )
  }
  return (
    <>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t('chatAccount.loadFailed', 'Could not load saved relays.')}
        </p>
      )}
      {relays.length > 0 && (
        <div className="max-h-64 divide-y overflow-y-auto account-list-scrollbar">
          {relays.map((row) => (
            <div key={row.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{row.name}</p>
                <p className="truncate text-xs text-muted-foreground" title={row.baseUrl}>
                  {row.baseUrl}
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setDraft(row)}>
                {t('chatAccount.edit', 'Edit')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setRemoving(row)}>
                {remove}
              </Button>
            </div>
          ))}
        </div>
      )}
      {message}
      <DialogFooter>
        <Button
          disabled={failed || busy}
          onClick={() => setDraft({ id: '', name: '', baseUrl: '' })}
        >
          {add}
        </Button>
      </DialogFooter>
    </>
  )
}

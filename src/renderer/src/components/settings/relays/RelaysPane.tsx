// @protected-copy scope=file
import { relaysChanged, useRelays } from './use-relays'
import { RelayStatus } from './RelayStatus'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import {
  codexRelayBaseUrl,
  type CodexRelay,
  type CodexRelayAction
} from '../../../../../shared/agent-accounts/codex/codex-relay'

type RelayEdit = { type: 'remove' | 'save'; row: CodexRelay }

export function RelaysPane() {
  const t = useTranslate()
  const { relays, loaded, failed } = useRelays()
  const [edit, setEdit] = useState<RelayEdit | null>(null)
  const add = t('chatAccount.add', 'Add relay')
  return (
    <div className="space-y-4">
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {t('chatAccount.loadFailed', 'Could not load saved relays.')}
        </p>
      ) : (
        loaded &&
        relays.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t('relays.empty', 'No relays yet. Add a name, base URL and API key to get started.')}
          </p>
        )
      )}
      {relays.map((row) => (
        <section key={row.id} className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={row.name}>
                {row.name}
              </p>
              <p className="truncate text-xs text-muted-foreground" title={row.baseUrl}>
                {row.baseUrl}
              </p>
              {row.chatCompletions && (
                <p className="text-xs text-muted-foreground">
                  {t('relays.chatMode', 'Chat Completions compatibility')}
                </p>
              )}
            </div>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setEdit({ type: 'save', row })}>
                {t('chatAccount.edit', 'Edit')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEdit({ type: 'remove', row })}>
                {t('chatAccount.remove', 'Delete')}
              </Button>
            </div>
          </div>
          <RelayStatus id={row.id} />
        </section>
      ))}
      <Button
        size="sm"
        disabled={failed || !loaded}
        onClick={() => setEdit({ type: 'save', row: { id: '', name: '', baseUrl: '' } })}
      >
        {add}
      </Button>
      {edit && <RelayEditor edit={edit} relays={relays} onClose={() => setEdit(null)} />}
    </div>
  )
}

function RelayEditor({
  edit,
  relays,
  onClose
}: {
  edit: RelayEdit
  relays: CodexRelay[]
  onClose: () => void
}) {
  const t = useTranslate()
  const [draft, setDraft] = useState(edit.row)
  const removing = edit.type === 'remove'
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const mutate = async (action: CodexRelayAction) => {
    const api = window.api.relays?.manage
    if (!api || busy) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await api(action)
      onClose()
      window.dispatchEvent(new Event(relaysChanged))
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
    }
    setBusy(false)
  }
  const cancel = (
    <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
      {t('chatAccount.cancel', 'Cancel')}
    </Button>
  )
  const remove = t('chatAccount.remove', 'Delete')

  const message = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  )
  const baseUrl = codexRelayBaseUrl(draft.baseUrl)
  const needsKey = !draft.id || edit.row.baseUrl !== baseUrl
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) {
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {removing
              ? t('relays.remove', 'Delete relay')
              : draft.id
                ? t('relays.edit', 'Edit relay')
                : t('chatAccount.add', 'Add relay')}
          </DialogTitle>
          <DialogDescription>
            {removing
              ? t(
                  'chatAccount.confirm',
                  'Delete {{name}}? Chats using it will need a new account before the next message.',
                  { name: draft.name }
                )
              : t(
                  'chatAccount.hint',
                  'After saving, Orca checks the model list using your API key. Choose this relay in a local Codex chat.'
                )}
          </DialogDescription>
        </DialogHeader>
        {removing ? (
          <>
            {message}
            <DialogFooter>
              {cancel}
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => void mutate({ type: 'remove', id: draft.id })}
              >
                {remove}
              </Button>
            </DialogFooter>
          </>
        ) : (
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
                    row.id !== draft.id &&
                    row.name.toLowerCase() === draft.name.trim().toLowerCase()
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
                chatCompletions: draft.chatCompletions ?? false,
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
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor="relay-chat-mode">
                  {t('relays.chatMode', 'Chat Completions compatibility')}
                </Label>
                <p id="relay-chat-help" className="text-xs text-muted-foreground">
                  {t(
                    'relays.chatHelp',
                    'For models without Responses support. Orca converts requests locally for this relay. Tool support depends on the model.'
                  )}
                </p>
              </div>
              <Switch
                id="relay-chat-mode"
                aria-describedby="relay-chat-help"
                checked={draft.chatCompletions ?? false}
                disabled={busy}
                onCheckedChange={(chatCompletions) => setDraft({ ...draft, chatCompletions })}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {t(
                'chatAccount.privacy',
                'Keys are encrypted locally. Changing the URL requires a new key and affects every chat using this relay.'
              )}
            </p>
            {message}
            <DialogFooter>
              {cancel}
              <Button
                type="submit"
                disabled={busy || !draft.name.trim() || (needsKey && !key.trim())}
              >
                {t('chatAccount.save', 'Save')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

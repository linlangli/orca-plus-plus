import { useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, Loader2, RefreshCw } from 'lucide-react'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { RelayProbe } from '../../../../../shared/agent-accounts/codex/codex-relay'

function probeMessage(probe: RelayProbe, t: Translate) {
  switch (probe.status) {
    case 'ready':
      return t('relays.ready', 'Connected · {{count}} models', { count: probe.models.length })
    case 'empty':
      return t('relays.noModels', 'Connected, but no models were returned.')
    case 'auth':
      return t('relays.auth', 'Access denied. Check the API key and its permissions.')
    case 'rateLimit':
      return t('relays.rateLimit', 'Rate limited. Try again later.')
    case 'timeout':
      return t('relays.timeout', 'Request timed out. Try again later.')
    case 'network':
      return t('relays.network', 'Cannot connect. Check the URL and network.')
    case 'invalid':
      return t('relays.invalid', 'Unrecognized model list. Check the base URL.')
    case 'secret':
      return t('relays.secret', 'Cannot read the API key. Save it again.')
    case 'http':
      return t('relays.http', 'Model list request failed (HTTP {{code}}). Check the base URL.', {
        code: probe.httpStatus
      })
  }
}

export function RelayStatus({ id }: { id: string }) {
  const t = useTranslate()
  const locale = useIntlLocale()
  const [probe, setProbe] = useState<RelayProbe>()
  const [version, setVersion] = useState(0)
  const [query, setQuery] = useState('')
  useEffect(() => {
    let current = true
    const api = window.api.relays
    if (api) {
      void api
        .probe(id, true)
        .then((next) => {
          if (current) {
            setProbe(next)
          }
        })
        .catch(() => {
          if (current) {
            setProbe({ status: 'network', models: [], checkedAt: Date.now() })
          }
        })
    }
    return () => {
      current = false
    }
  }, [id, version])
  const models = probe?.models ?? []
  const visible = models.filter((model) => model.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="status" className="flex min-w-0 items-center gap-2 text-xs">
          {!probe ? (
            <Loader2 className="size-4 shrink-0 animate-spin" />
          ) : probe.status === 'ready' ? (
            <CheckCircle2 className="size-4 shrink-0 text-status-success" />
          ) : (
            <CircleAlert className="size-4 shrink-0 text-muted-foreground" />
          )}
          <span>
            {probe
              ? probeMessage(probe, t)
              : t('relays.checking', 'Checking connectivity and models…')}
          </span>
          {probe && (
            <time className="text-muted-foreground">
              {new Date(probe.checkedAt).toLocaleTimeString(locale)}
            </time>
          )}
        </div>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={!probe}
          onClick={() => {
            setProbe(undefined)
            setQuery('')
            setVersion((v) => v + 1)
          }}
        >
          <RefreshCw />
          {t('relays.refresh', 'Check again')}
        </Button>
      </div>
      {models.length > 10 && (
        <Input
          type="search"
          placeholder={t('relays.filter', 'Filter models')}
          aria-label={t('relays.filter', 'Filter models')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {models.length > 0 && (
        <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto scrollbar-sleek">
          {visible.map((model) => (
            <Badge variant="secondary" key={model} className="max-w-full">
              <span className="truncate select-text" title={model}>
                {model}
              </span>
            </Badge>
          ))}
          {visible.length === 0 && (
            <p className="text-xs text-muted-foreground">
              {t('relays.noMatches', 'No matching models')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

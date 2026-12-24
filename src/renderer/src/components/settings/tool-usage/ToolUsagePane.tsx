// @protected-copy scope=file
import { useEffect, useState } from 'react'
import { getIntlLocale } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import type { ToolUsage } from '../../../../../shared/diagnostics/tool-usage'

const tokens = (row: ToolUsage) => row.input + row.output
export function ToolUsagePane() {
  const t = useTranslate()
  const number = new Intl.NumberFormat(getIntlLocale())
  const date = new Intl.DateTimeFormat(getIntlLocale(), { dateStyle: 'short', timeStyle: 'short' })

  const [version, refresh] = useState(0)
  const [rows, setRows] = useState<ToolUsage[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'calls' | 'tokens' | 'last'>('calls')
  useEffect(() => {
    let current = true
    const api = window.api.stats.toolUsage
    if (api) {
      void api().then(
        (data) => {
          if (current) {
            setRows(data)
          }
        },
        () => {
          if (current) {
            setFailed(true)
          }
        }
      )
    }
    return () => {
      current = false
    }
  }, [version])
  const value = (row: ToolUsage) => (sort === 'tokens' ? tokens(row) : row[sort])
  const filtered = (rows ?? [])
    .filter((row) => `${row.server} ${row.name}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => value(b) - value(a) || a.name.localeCompare(b.name))
  const calls = t('toolUsage.calls', 'Calls')
  const estimate = t('toolUsage.tokens', 'Est. tokens')
  const last = t('toolUsage.last', 'Last used')
  const search = t('toolUsage.search', 'Search skills, servers and tools')
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="min-w-40 flex-1"
          value={query}
          aria-label={search}
          placeholder={search}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!rows && !failed}
          onClick={() => {
            setRows(null)
            setFailed(false)
            refresh((n) => n + 1)
          }}
        >
          {t('toolUsage.refresh', 'Refresh')}
        </Button>
      </div>
      {!rows ? (
        <p role="status" className="text-sm text-muted-foreground">
          {failed
            ? t('toolUsage.error', 'Could not read local chat history.')
            : t('toolUsage.loading', 'Reading local chat history…')}
        </p>
      ) : (
        (['skill', 'mcp'] as const).map((kind) => {
          const items = filtered.filter((row) => row.kind === kind)
          const totals = items.reduce(
            (sum, r) => ({ calls: sum.calls + r.calls, tokens: sum.tokens + tokens(r) }),
            { calls: 0, tokens: 0 }
          )
          return (
            <SettingsGroup
              key={kind}
              title={
                kind === 'skill'
                  ? t('toolUsage.skills', 'Skills')
                  : t('toolUsage.tools', 'MCP tools')
              }
              description={`${calls} ${number.format(totals.calls)} · ${estimate} ${number.format(totals.tokens)}`}
            >
              {!items.length ? (
                <p className="py-4 text-settings-detail text-muted-foreground">
                  {query.trim()
                    ? t('toolUsage.none', 'No matches')
                    : t('toolUsage.empty', 'No recorded calls')}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-settings-detail tabular-nums">
                    <thead className="whitespace-nowrap text-muted-foreground">
                      <tr>
                        <th className="py-3 text-left font-medium">
                          {t('toolUsage.name', 'Name')}
                        </th>
                        {(['calls', 'tokens', 'last'] as const).map((key) => (
                          <th
                            key={key}
                            aria-sort={sort === key ? 'descending' : 'none'}
                            className="pl-3 font-medium"
                          >
                            <Button size="sm" variant="ghost" onClick={() => setSort(key)}>
                              {key === 'calls' ? calls : key === 'tokens' ? estimate : last}
                              {sort === key ? ' ↓' : ''}
                            </Button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((row) => (
                        <tr key={JSON.stringify([row.server, row.name])} className="border-t">
                          <th
                            scope="row"
                            className="max-w-56 break-words py-3 text-left text-sm font-medium"
                          >
                            {row.name}
                            {row.server && (
                              <div className="text-settings-detail font-normal text-muted-foreground">
                                {row.server}
                              </div>
                            )}
                          </th>
                          <td className="px-2">
                            {number.format(row.calls)}
                            {row.failed > 0 && (
                              <div className="whitespace-nowrap text-muted-foreground">
                                {t('toolUsage.failed', 'Failed')} {row.failed}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2">
                            {number.format(tokens(row))}
                            <div className="text-muted-foreground">
                              {t('toolUsage.args', 'Args')} {number.format(row.input)} ·{' '}
                              {t('toolUsage.result', 'Result')} {number.format(row.output)}
                            </div>
                          </td>
                          <td className="pl-3">{date.format(row.last)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SettingsGroup>
          )
        })
      )}
    </div>
  )
}

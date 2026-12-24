import { memo } from 'react'
import { Check, CircleAlert, Command, ShieldCheck, Terminal } from 'lucide-react'
import type { Snapshot } from '../../protocol'
import { mergeSessionDeltas } from './search-snapshot'

export const Timeline = memo(function Timeline({ events }: { events: Snapshot['events'] }) {
  return mergeSessionDeltas(events).map(({ type, text, sequence }) => {
    if (type === 'user') {
      return (
        <div
          data-sequence={sequence}
          key={sequence}
          className="ml-auto mt-7 mb-5 w-fit max-w-[85%] rounded-2xl bg-muted px-4 py-2.5 whitespace-pre-wrap text-foreground select-text"
        >
          {text}
        </div>
      )
    }
    if (type === 'delta') {
      return (
        <p
          data-sequence={sequence}
          key={sequence}
          className="my-3 leading-6 whitespace-pre-wrap select-text"
        >
          {text}
        </p>
      )
    }
    const Icon =
      type === 'tool'
        ? Terminal
        : type === 'done'
          ? Check
          : type === 'error'
            ? CircleAlert
            : type === 'notice'
              ? Command
              : ShieldCheck
    return (
      <div
        data-sequence={sequence}
        key={sequence}
        className={`my-2 flex items-start gap-2 text-xs leading-5 ${type === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
      >
        <Icon className="mt-1 size-3 shrink-0" />
        {type === 'tool' || type === 'approval' ? (
          <details className="min-w-0">
            <summary className="truncate hover:text-foreground">{text.split('\n')[0]}</summary>
            <pre className="mt-2 whitespace-pre-wrap break-all select-text">{text}</pre>
          </details>
        ) : (
          <span>{text}</span>
        )}
      </div>
    )
  })
})

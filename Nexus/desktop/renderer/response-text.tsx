import { ReplyImage } from './message-image'
import { codeFenceLabel } from './code-fence-label'
import { Fragment, memo, useDeferredValue, useEffect, useState, type ReactNode } from 'react'
import { Lexer, type Token, type Tokens } from 'marked'
import { Check, CircleAlert, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { createTextRowKey } from './text-row-key'

export function CopyText({ text, label }: { text: string; label: string }) {
  const [result, setResult] = useState<'已复制' | '复制失败'>()
  useEffect(() => {
    if (result) {
      const timer = window.setTimeout(() => setResult(undefined), 1600)
      return () => window.clearTimeout(timer)
    }
  }, [result])
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setResult('已复制')
    } catch {
      setResult('复制失败')
    }
  }
  const Icon = !result ? Copy : result === '已复制' ? Check : CircleAlert
  return (
    <Button
      size="xs"
      variant="ghost-muted"
      className="h-6 gap-1 px-2 text-xs font-normal"
      aria-label={label}
      onClick={() => void copy()}
    >
      <Icon className="size-3.5" />
      <span aria-live="polite">{result ?? '复制'}</span>
    </Button>
  )
}

function tableRow(cells: Tokens.TableCell[], depth: number) {
  return cells.map(({ header, tokens, align }, column) => {
    const Cell = header ? 'th' : 'td'
    return (
      <Cell
        key={column}
        className={`border-b border-border px-2.5 py-1.5 align-top ${header ? 'bg-muted font-medium' : ''}`}
        style={{ textAlign: align ?? 'left' }}
      >
        {nodes(tokens, depth)}
      </Cell>
    )
  })
}

function render(token: Token, depth: number): ReactNode {
  if (depth > 32) {
    return token.raw
  }
  const children = () =>
    'tokens' in token && token.tokens ? nodes(token.tokens, depth) : token.raw
  switch (token.type) {
    case 'image':
      return <ReplyImage path={token.href} alt={token.text} />
    case 'text': {
      if (token.tokens) {
        return children()
      }
      // Some agents wrap the local path onto a separate line or omit angle brackets around spaces.
      const image = token.text.match(
        /^!\[([^\]\n]*)\][ \t]*(?:\n[ \t]*)?\(([^<>\n]+\.(?:png|jpe?g|gif|webp))\)$/i
      )
      return image ? <ReplyImage alt={image[1]} path={image[2]} /> : token.text
    }
    case 'escape':
      return token.text
    case 'space':
    case 'def':
      return null
    case 'hr':
      return <hr className="border-border" />
    case 'br':
      return <br />
    case 'strong':
      return <strong className="font-semibold">{children()}</strong>
    case 'em':
      return <em>{children()}</em>
    case 'del':
      return <del>{children()}</del>
    case 'paragraph':
      return <p>{children()}</p>
    case 'blockquote':
      return (
        <blockquote className="space-y-2 border-l-2 border-border pl-3">{children()}</blockquote>
      )
    case 'heading':
      return (
        <div role="heading" aria-level={token.depth} className="pt-1 font-semibold">
          {children()}
        </div>
      )
    case 'list':
      return token.ordered ? (
        <ol start={token.start || 1} className="list-decimal space-y-1 pl-5">
          {nodes(token.items, depth)}
        </ol>
      ) : (
        <ul className="list-disc space-y-1 pl-5 marker:text-muted-foreground">
          {nodes(token.items, depth)}
        </ul>
      )
    case 'list_item':
      return <li className={token.task ? 'list-none' : undefined}>{children()}</li>
    case 'checkbox':
      return token.checked ? '☑ ' : '☐ '
    case 'table': {
      const rows: Tokens.TableCell[][] = token.rows
      const rowKey = createTextRowKey()
      return (
        <div className="overflow-x-auto rounded-lg">
          <table className="w-full text-settings-detail leading-5">
            <thead>
              <tr>{tableRow(token.header, depth)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const content = JSON.stringify(row.map((cell) => cell.text))
                return <tr key={rowKey(content)}>{tableRow(row, depth)}</tr>
              })}
            </tbody>
          </table>
        </div>
      )
    }
    case 'code':
      return (
        <section className="overflow-hidden rounded-xl bg-muted">
          <header className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs text-muted-foreground select-none">
            <span className="truncate pl-1.5 font-mono">{codeFenceLabel(token.lang)}</span>
            <CopyText text={token.text} label="复制代码" />
          </header>
          <pre className="overflow-x-auto px-3.5 pb-3 font-mono text-xs leading-5">
            <code>{token.text}</code>
          </pre>
        </section>
      )
    case 'codespan':
      return (
        <code className="rounded bg-muted px-1 py-0.5 font-mono text-settings-detail">
          {token.text}
        </code>
      )
    case 'link':
      return (
        <span
          title={token.href}
          className="underline decoration-muted-foreground/50 underline-offset-3"
        >
          {children()}
        </span>
      )
    default:
      return token.raw
  }
}

function nodes(tokens: Token[], depth = 0) {
  let offset = 0
  return tokens.map((token) => {
    const start = offset
    offset += token.raw.length
    return <Fragment key={start}>{render(token, depth + 1)}</Fragment>
  })
}

const MarkdownBlock = memo(
  function MarkdownBlock({ token }: { token: Token }) {
    try {
      return render(token, 1)
    } catch {
      return <p className="whitespace-pre-wrap">{token.raw}</p>
    }
  },
  (a, b) => a.token.type === b.token.type && a.token.raw === b.token.raw
)

function format(text: string) {
  // Raw HTML stays in text nodes. Only Markdown images use the guarded preview.
  if (text.length <= 128 * 1024) {
    try {
      const tokens = Lexer.lex(text)
      if (Object.keys(tokens.links).length) {
        return nodes(tokens)
      }
      let offset = 0
      return tokens.map((token) => {
        const start = offset
        offset += token.raw.length
        return <MarkdownBlock key={start} token={token} />
      })
    } catch {
      // Preserve the streamed text if the parser cannot recover from an unfinished block.
    }
  }
  return <p className="whitespace-pre-wrap">{text}</p>
}

const MarkdownBody = memo(function MarkdownBody({ text }: { text: string }) {
  return <div className="space-y-2.5 leading-relaxed wrap-anywhere select-text">{format(text)}</div>
})
export const ResponseText = memo(function ResponseText({
  text,
  live = false
}: {
  text: string
  live?: boolean
}) {
  const deferred = useDeferredValue(text)
  return <MarkdownBody text={live ? deferred : text} />
})

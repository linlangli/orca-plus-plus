import { useEffect, useRef, useState } from 'react'
import { InsertDraft } from './tool-draft'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { Eraser, RotateCcw, SquareTerminal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { IconButton } from './workbench-controls'
import { explain } from './session-state'

function createTerminal(workspace: string, root: HTMLDivElement) {
  const id = crypto.randomUUID()
  const node = document.createElement('div')
  node.className = 'h-full min-w-0'
  root.replaceChildren(node)
  const style = getComputedStyle(document.body)
  const color = (name: string) => {
    const span = document.createElement('span')
    span.style.color = style.getPropertyValue(name)
    node.append(span)
    const value = getComputedStyle(span).color
    span.remove()
    const canvas = document.createElement('canvas').getContext('2d')
    if (!canvas) {
      return value
    }
    canvas.fillStyle = value
    canvas.fillRect(0, 0, 1, 1)
    const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data
    return `rgb(${r}, ${g}, ${b})`
  }
  const term = new Terminal({
    fontSize: 13,
    fontFamily: 'Menlo, Consolas, monospace',
    cursorBlink: true,
    scrollback: 4000,
    theme: { background: color('--background'), foreground: color('--foreground') }
  })
  const fit = new FitAddon()
  term.loadAddon(fit)
  term.open(node)
  fit.fit()
  const api = window.nexus
  let disposed = false
  const instance = { term, node, fit, status: '启动中', notify: (_status: string) => {}, destroy }
  function status(value: string) {
    instance.status = value
    instance.notify(value)
  }
  function failed(e: unknown) {
    if (!disposed) {
      status(explain(e))
    }
  }
  let ack = 0
  const off = api.onTerminal((event) => {
    if (disposed || event.id !== id) {
      return
    }
    if (event.text) {
      const size = event.text.length
      term.write(event.text, () => {
        ack += size
        if (!disposed && ack >= 65536) {
          void api.terminal(id, { kind: 'consumed', size: ack }).catch(() => {})
          ack = 0
        }
      })
    }
    if (event.exit !== undefined) {
      status(`已退出 · ${event.exit}`)
    }
  })
  const started = api
    .terminal(id, { kind: 'start', workspace, cols: term.cols, rows: term.rows })
    .then(() => {
      if (disposed) {
        return api.terminal(id, { kind: 'close' })
      }
      if (instance.status === '启动中') {
        status('运行中')
      }
      term.onData((text) => {
        for (let i = 0; i < text.length; i += 32768) {
          void api.terminal(id, { kind: 'write', text: text.slice(i, i + 32768) }).catch(failed)
        }
      })
      term.onResize(
        ({ cols, rows }) => void api.terminal(id, { kind: 'resize', cols, rows }).catch(failed)
      )
    })
    .catch(failed)
  function destroy() {
    disposed = true
    off()
    term.dispose()
    node.remove()
    void started.then(() => api.terminal(id, { kind: 'close' })).catch(() => {})
  }
  return instance
}
const terminals = new Map<string, ReturnType<typeof createTerminal>>()
export function closeTerminal(workspace: string) {
  terminals.get(workspace)?.destroy()
  terminals.delete(workspace)
}
export function TerminalPanel({
  workspace,
  path,
  visible
}: {
  workspace: string
  path: string
  visible: boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  const [generation, restart] = useState(0)
  const [status, report] = useState('启动中')
  useEffect(() => {
    const box = root.current
    if (!visible || !box) {
      return
    }
    const active = terminals.get(workspace) ?? createTerminal(workspace, box)
    terminals.set(workspace, active)
    if (active.node.parentNode !== box) {
      box.replaceChildren(active.node)
    }
    active.notify = report
    active.notify(active.status)
    active.term.focus()
    const observer = new ResizeObserver(() => {
      if (box.clientWidth && box.clientHeight) {
        active.fit.fit()
      }
    })
    observer.observe(box)
    return () => {
      observer.disconnect()
      active.notify = () => {}
    }
  }, [workspace, generation, visible])
  return (
    <section className={visible ? 'flex min-h-0 flex-1 flex-col' : 'hidden'} aria-label="项目终端">
      <div className="flex items-center gap-2 px-3 py-1 text-xs text-muted-foreground">
        <SquareTerminal className="size-4" />
        <span className="min-w-0 flex-1 truncate" title={path}>
          {path}
        </span>
        <span className="max-w-1/2 truncate" title={status}>
          {status}
        </span>
        <InsertDraft
          label="插入选中的终端输出"
          read={() => terminals.get(workspace)?.term.getSelection() ?? ''}
        />
        <IconButton label="清屏" onClick={() => terminals.get(workspace)?.term.clear()}>
          <Eraser />
        </IconButton>
        {status !== '运行中' && status !== '启动中' && (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              closeTerminal(workspace)
              restart((v) => v + 1)
            }}
          >
            <RotateCcw />
            重新启动
          </Button>
        )}
      </div>
      <div className="min-h-0 flex-1 px-2 pb-2" ref={root} />
    </section>
  )
}

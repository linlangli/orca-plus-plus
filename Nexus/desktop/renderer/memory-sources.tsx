import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { MemoryEntry } from '../../protocol/project'
import { redactString } from '../../../src/shared/observability/redactor'
async function describe(workspace: string, path: string) {
  const file = await window.nexus.files(workspace, { kind: 'read', path })
  if (file.kind !== 'read' || file.redacted) {
    return ''
  }
  if (path === 'package.json') {
    const pkg = JSON.parse(file.content)
    const tools = Object.keys({ ...pkg.devDependencies, ...pkg.dependencies }).filter((n) =>
      [
        'react',
        'vue',
        'electron',
        'vite',
        'typescript',
        'svelte',
        'next',
        'vitest',
        'tailwindcss'
      ].includes(n)
    )
    const tasks = Object.keys(pkg.scripts ?? {}).filter((n) =>
      ['dev', 'build', 'start', 'lint', 'test', 'typecheck', 'check'].includes(n)
    )
    return [
      tools.length ? `技术栈：${tools.join('、')}` : '',
      tasks.length ? `可用脚本：${tasks.join('、')}` : ''
    ]
      .filter(Boolean)
      .join('\n')
  }
  return file.content
    .split('\n')
    .filter((s) => /^# |^[-*] |^(?:npm|pnpm|yarn|bun) /.test(s))
    .slice(0, 6)
    .join('\n')
    .slice(0, 800)
}
export function MemorySources({
  history,
  workspace,
  reply,
  apply
}: {
  history: MemoryEntry[]
  workspace: string
  reply: string
  apply: (tree: boolean, text: string, source: string, replace: boolean) => void
}) {
  const [text, preview] = useState('')
  const [source, label] = useState('')
  const [error, fail] = useState('')
  const [pending, wait] = useState(false)
  async function collect() {
    wait(true)
    fail('')
    const files = ['package.json', 'README.md', 'AGENTS.md']
    const data = await Promise.all(files.map((f) => describe(workspace, f).catch(() => '')))
    const names = files.filter((_, i) => data[i])
    label(names.join('、'))
    preview(redactString(data.filter(Boolean).join('\n')))
    if (!names.length) {
      fail('未发现可提取的项目约定或脚本')
    }
    wait(false)
  }
  return (
    <>
      <div className="flex flex-wrap gap-1">
        <Button variant="secondary" size="xs" disabled={pending} onClick={() => void collect()}>
          提取项目约定
        </Button>
        <Button
          variant="ghost"
          size="xs"
          disabled={pending || !reply}
          onClick={() => {
            fail('')
            label('会话决策')
            preview(redactString(reply))
          }}
        >
          从回复记录决策
        </Button>
      </div>
      {error && <p>{error}</p>}
      {text && (
        <div className="space-y-1">
          <strong>核对来源 · {source}</strong>
          <textarea
            aria-label="记忆候选"
            className="min-h-24 w-full rounded-md bg-muted p-2"
            value={text}
            onChange={(e) => preview(e.target.value)}
          />
          <div className="flex flex-wrap gap-1">
            {[false, true].map((tree) => (
              <Button
                key={String(tree)}
                size="xs"
                variant="secondary"
                onClick={() => apply(tree, text, source, false)}
              >
                {tree ? '追加到工作树' : '追加到项目'}
              </Button>
            ))}
            <Button size="xs" variant="ghost" onClick={() => preview('')}>
              取消
            </Button>
          </div>
        </div>
      )}
      {history.length > 0 && (
        <details>
          <summary className="cursor-pointer">记忆历史</summary>
          {history.map((h) => (
            <div className="py-1" key={String(h.tree) + h.version}>
              <span>
                {h.tree ? '工作树' : '项目'} v{h.version} · {h.source}
              </span>
              <div className="text-muted-foreground">{new Date(h.time).toLocaleString()}</div>
              <p className="max-h-24 overflow-auto whitespace-pre-wrap break-words">
                {h.text || '空白'}
              </p>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => apply(h.tree, h.text, `恢复 v${h.version}`, true)}
              >
                恢复到草稿
              </Button>
            </div>
          ))}
        </details>
      )}
    </>
  )
}

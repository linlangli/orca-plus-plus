import { useState } from 'react'
import { Download, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { IntegrationView } from '../../protocol/integrations'
import type { useIntegrations } from './tool-selection'
export function ImportOrca({
  pending,
  run
}: Pick<ReturnType<typeof useIntegrations>, 'pending' | 'run'>) {
  const [busy, wait] = useState(false)
  return (
    <Button
      size="sm"
      variant="outline"
      title="导入本机 Skill 和 Orca MCP，连接已启用的服务器，保留同名配置"
      disabled={pending}
      onClick={async () => {
        wait(true)
        try {
          await run({ kind: 'importOrca' })
        } finally {
          wait(false)
        }
      }}
    >
      {busy ? <LoaderCircle className="animate-spin" /> : <Download />}
      {busy ? '正在导入…' : '从 Orca 导入'}
    </Button>
  )
}
export function ImportReport({ report }: Pick<IntegrationView, 'report'>) {
  if (!report) {
    return null
  }
  const { skills, servers, existing, notes } = report
  return (
    <div
      role="status"
      className="max-h-32 overflow-auto border-b border-border bg-muted/50 px-5 py-3"
    >
      <p>
        新增 {skills} 个 Skill · {servers} 个 MCP
        {existing > 0 && ` · 已保留 ${existing} 个同名配置`}
      </p>
      {notes.map((note) => (
        <p key={note} className="mt-1 text-muted-foreground">
          {note}
        </p>
      ))}
    </div>
  )
}

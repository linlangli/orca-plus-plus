import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { FolderOpen, RefreshCw, Trash2 } from 'lucide-react'
import type { Integration, IntegrationView, Permission } from '../../protocol/integrations'
import type { useIntegrations } from './tool-selection'
import { explain } from './session-state'
type Data = ReturnType<typeof useIntegrations>
const control = 'rounded-md border border-border bg-background px-2 py-1.5 text-xs text-foreground'
function Scope({
  targets,
  value,
  set
}: {
  targets: IntegrationView['targets']
  value: string
  set: (id: string) => void
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      可用范围
      <select className={`${control} max-w-56`} value={value} onChange={(e) => set(e.target.value)}>
        <option value="global">全局</option>
        {value !== 'global' && !targets.some((t) => t.id === value) && (
          <option value={value}>原范围不可用</option>
        )}
        {targets.map((t) => (
          <option value={t.id} key={t.id}>
            {t.bot ? '机器人' : '项目'} · {t.name}
          </option>
        ))}
      </select>
    </label>
  )
}
function Contents({
  entry,
  change
}: {
  entry: Integration
  change?: (name: string, permission: Permission) => void
}) {
  return entry.kind === 'skill' ? (
    <>
      <div className="flex shrink-0 items-center justify-between gap-3">
        <span className="font-medium">SKILL.md</span>
        {entry.files.length > 0 && (
          <span className="truncate text-2xs text-muted-foreground" title={entry.files.join('、')}>
            源目录 · {entry.files.length} 项
          </span>
        )}
      </div>
      <pre
        className={`${change ? 'min-h-32 flex-1' : 'max-h-60'} scrollbar-sleek overflow-auto rounded-lg bg-foreground/5 p-3 font-mono text-xs font-normal leading-5 whitespace-pre-wrap [overflow-wrap:anywhere] select-text`}
      >
        {entry.description}
      </pre>
    </>
  ) : (
    <div className="divide-y divide-border">
      <p className="pb-2 font-medium">工具权限 · {entry.tools.length}</p>
      {entry.tools.map((t) => (
        <div key={t.name} className="flex items-center justify-between gap-2 py-2">
          <div className="min-w-0">
            <p className="font-mono break-all">{t.name}</p>
            <p className="line-clamp-2 text-muted-foreground" title={t.description}>
              {t.description}
            </p>
          </div>
          {change ? (
            <select
              className={control}
              aria-label={t.name}
              value={t.permission}
              onChange={(e) =>
                change(
                  t.name,
                  e.target.value === 'allow' ? 'allow' : e.target.value === 'deny' ? 'deny' : 'ask'
                )
              }
            >
              <option value="ask">每次询问</option>
              <option value="allow">允许</option>
              <option value="deny">禁用</option>
            </select>
          ) : (
            <span className="shrink-0 text-muted-foreground">每次询问</span>
          )}
        </div>
      ))}
    </div>
  )
}
export function AddIntegration({
  kind,
  data,
  done
}: {
  kind: Integration['kind']
  data: Data
  done: (id?: string) => void
}) {
  const { run, fail, pending, view } = data
  const [source, setSource] = useState('')
  const [name, setName] = useState('')
  const [stdio, local] = useState(false)
  const [args, params] = useState('')
  const [token, secret] = useState('')
  const [scope, setScope] = useState('global')
  const [enabled, enable] = useState(true)
  const [preview, show] = useState<Integration>()
  const skill = kind === 'skill'
  async function submit() {
    if (preview) {
      if (await run({ kind: 'install', ticket: preview.id, scope, enabled })) {
        done(preview.id)
      }
      return
    }
    const result = await run(
      skill
        ? { kind: 'preview', source }
        : {
            kind: 'test',
            server: {
              name,
              transport: stdio ? 'stdio' : 'http',
              address: source,
              args: stdio ? args.split('\n').filter(Boolean) : [],
              token: stdio ? '' : token
            }
          }
    )
    show(result?.preview)
  }
  return (
    <form
      className="mx-auto max-w-lg space-y-4 py-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <h3 className="text-sm font-semibold">{skill ? '导入 Skill' : '添加 MCP 服务器'}</h3>
      {preview ? (
        <>
          <p className="break-all">
            {preview.name} · {preview.source}
          </p>
          <Contents entry={preview} />
        </>
      ) : skill ? (
        <>
          <label className="block space-y-2">
            技能目录或 HTTPS Git 仓库
            <Input
              required
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="选择包含 SKILL.md 的目录"
            />
          </label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              void window.nexus
                .selectDirectory()
                .then((path) => {
                  if (path) {
                    setSource(path)
                  }
                })
                .catch((e) => fail(explain(e)))
            }
          >
            <FolderOpen />
            选择目录
          </Button>
          <p className="text-muted-foreground">
            导入 SKILL.md 指令快照。源目录里的脚本和资源不会自动安装。
          </p>
        </>
      ) : (
        <>
          <Input
            required
            maxLength={100}
            value={name}
            placeholder="服务器名称"
            aria-label="服务器名称"
            onChange={(e) => setName(e.target.value)}
          />
          <div className="flex gap-1">
            {['HTTP', 'stdio'].map((label, i) => (
              <Button
                type="button"
                size="sm"
                variant={stdio === !!i ? 'secondary' : 'ghost'}
                key={label}
                onClick={() => {
                  local(!!i)
                  setSource('')
                }}
              >
                {label}
              </Button>
            ))}
          </div>
          <Input
            required
            value={source}
            onChange={(e) => setSource(e.target.value)}
            aria-label={stdio ? '启动命令' : '服务器地址'}
            placeholder={stdio ? '可执行文件，如 npx' : 'https://example.com/mcp'}
          />
          {stdio ? (
            <>
              <Textarea
                aria-label="参数"
                value={args}
                onChange={(e) => params(e.target.value)}
                placeholder="每行一个参数，无需引号"
              />
              <p className="text-muted-foreground">
                测试连接会在本机启动该程序，请确认命令来源可信。
              </p>
            </>
          ) : (
            <Input
              type="password"
              autoComplete="off"
              aria-label="访问令牌"
              placeholder="Bearer Token（可选）"
              value={token}
              onChange={(e) => secret(e.target.value)}
            />
          )}
        </>
      )}
      <Scope targets={view.targets} value={scope} set={setScope} />
      <label className="flex justify-between">
        立即启用
        <Switch checked={enabled} onCheckedChange={enable} />
      </label>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() => (preview ? show(undefined) : done())}
        >
          {preview ? '上一步' : '取消'}
        </Button>
        <Button size="sm" type="submit" disabled={pending}>
          {pending ? '正在处理…' : preview ? '确认添加' : skill ? '预览技能' : '测试连接'}
        </Button>
      </div>
    </form>
  )
}
export function IntegrationDetail({
  entry,
  data,
  close
}: {
  entry: Integration
  data: Data
  close: () => void
}) {
  const { id, kind, source } = entry
  const [confirm, ask] = useState(false)
  const [token, secret] = useState('')
  const [updated, mark] = useState(false)
  const { view, run, pending } = data
  return (
    <fieldset
      disabled={pending}
      className={
        kind === 'skill'
          ? 'flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 [&>*:not(pre)]:shrink-0'
          : 'min-w-0 space-y-4'
      }
    >
      <p className="truncate font-normal text-muted-foreground select-text" title={source}>
        {source}
      </p>
      <Scope
        value={entry.scope}
        targets={view.targets}
        set={(scope) => void run({ kind: 'configure', id, scope })}
      />
      <p className="font-normal text-muted-foreground">
        全局适用于项目和临时聊天，机器人需单独分配。
      </p>
      <Contents
        entry={entry}
        change={(name, permission) =>
          void run({ kind: 'configure', id, tool: { name, permission } })
        }
      />
      {entry.description === 'HTTP' && (
        <Input
          type="password"
          placeholder="新令牌（留空保留原授权）"
          value={token}
          onChange={(e) => secret(e.target.value)}
        />
      )}
      <div className="flex items-center justify-end gap-2">
        <span role="status" className="mr-auto text-xs font-medium text-status-success">
          {updated && !confirm && (kind === 'skill' ? '已更新' : '已连接')}
        </span>
        {confirm ? (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => ask(false)}
          >
            取消
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 bg-foreground/10 text-xs has-[>svg]:px-2.5 hover:bg-foreground/15"
            onClick={async () => {
              mark(false)
              if (await run({ kind: 'refresh', id, token: token || undefined })) {
                secret('')
                mark(true)
              }
            }}
          >
            <RefreshCw className="size-3.5" />
            {kind === 'skill' ? '从来源更新' : '重新连接'}
          </Button>
        )}
        <Button
          className="h-7 gap-1.5 text-xs has-[>svg]:px-2.5 data-[confirm=false]:bg-destructive/10 data-[confirm=false]:text-destructive data-[confirm=false]:hover:bg-destructive/15"
          data-confirm={confirm}
          variant={confirm ? 'destructive' : 'ghost'}
          size="sm"
          onClick={async () => {
            if (!confirm) {
              ask(true)
            } else if (await run({ kind: 'remove', id })) {
              close()
            }
          }}
        >
          <Trash2 className="size-3.5" />
          {confirm ? '确认移除' : '移除'}
        </Button>
      </div>
    </fieldset>
  )
}

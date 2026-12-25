import { useEffect, useRef, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  Folder,
  CodeXml,
  BookOpen,
  Box,
  Globe,
  Layers,
  Settings2,
  X
} from 'lucide-react'
import type { Snapshot } from '../../protocol'
import { icons, tones, type Appearance, type LibraryAction } from '../../protocol/library'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { IconButton } from './workbench-controls'
import { busy, explain } from './session-state'
const glyphs = {
  folder: Folder,
  code: CodeXml,
  book: BookOpen,
  box: Box,
  globe: Globe,
  layers: Layers
}
const colors = {
  default: 'text-muted-foreground',
  primary: 'text-primary',
  success: 'text-status-success',
  warning: 'text-status-warning-foreground',
  destructive: 'text-destructive'
}
export function ProjectIcon({ style }: { style: Appearance }) {
  const Icon = glyphs[style.icon]
  return <Icon className={colors[style.tone]} />
}
type View = { id: string; page: 'settings' | 'sessions' | 'restore' | 'remove'; selected?: string }
export function useLibrary(snapshot: Snapshot | undefined, refresh: () => void) {
  const [view, show] = useState<View>()
  return {
    actions: (id: string) =>
      snapshot
        ? [
            { label: '项目设置', icon: <Settings2 />, run: () => show({ id, page: 'settings' }) },
            { label: '管理会话', icon: <Archive />, run: () => show({ id, page: 'sessions' }) },
            {
              label: '移除项目',
              icon: <X />,
              destructive: true,
              run: () => show({ id, page: 'remove' })
            }
          ]
        : [],
    session: (id: string, selected: string) =>
      snapshot
        ? [
            {
              label: '归档会话',
              icon: <Archive />,
              run: () => show({ id, selected, page: 'sessions' })
            }
          ]
        : [],
    restore: snapshot?.removedProjects?.length ? (
      <IconButton label="已移除项目" onClick={() => show({ id: '', page: 'restore' })}>
        <ArchiveRestore />
      </IconButton>
    ) : null,
    dialog: view && snapshot && (
      <LibraryDialog
        view={view}
        snapshot={snapshot}
        close={() => show(undefined)}
        refresh={refresh}
      />
    )
  }
}
function LibraryDialog({
  view,
  snapshot,
  close,
  refresh
}: {
  view: View
  snapshot: Snapshot
  close: () => void
  refresh: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { id, page } = view
  const project = snapshot.projects.find((p) => p.id === id)
  const dirs = snapshot.workspaces.filter((w) => w.projectId === id)
  const root = dirs.find((w) => w.id === id)
  const [style, set] = useState<Appearance>(project?.style ?? { icon: 'folder', tone: 'default' })
  const [path, selectPath] = useState('')
  const [archived, toggle] = useState(false)
  const [selection, select] = useState(view.selected ? [view.selected] : [])
  const [query, search] = useState('')
  const [pending, wait] = useState(false)
  const [error, fail] = useState('')
  useEffect(() => {
    const el = ref.current
    el?.showModal()
    return () => el?.close()
  }, [])
  async function perform(action: LibraryAction, key = id) {
    wait(true)
    try {
      await window.nexus.organize(key, action)
      refresh()
      close()
    } catch (e) {
      fail(explain(e))
      wait(false)
    }
  }
  const byWorkspace = new Map(dirs.map((w) => [w.id, w]))
  const byId = new Map(snapshot.sessions.map((s) => [s.id, s]))
  const sessions = (archived ? (snapshot.archivedSessions ?? []) : snapshot.sessions).flatMap(
    (s) => {
      const folder = byWorkspace.get(s.workspaceId)
      const label = `${folder?.name} / ${s.title}`
      const active = byId.get(s.id)
      return folder && label.toLowerCase().includes(query.toLowerCase().trim())
        ? [{ id: s.id, label, locked: !!active && (busy(active) || !!active.queue.items.length) }]
        : []
    }
  )
  const title = {
    settings: '项目设置',
    sessions: '管理会话',
    remove: '移除项目',
    restore: '已移除项目'
  }[page]
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      className="m-auto w-[min(92vw,28rem)] rounded-2xl bg-popover p-5 text-sm text-popover-foreground shadow-lg backdrop:bg-foreground/15"
    >
      <header className="mb-4 flex items-center gap-2">
        <strong className="shrink-0">{title}</strong>
        <span className="flex-1 truncate text-muted-foreground">{project?.name}</span>
        <IconButton label="关闭" onClick={close}>
          <X />
        </IconButton>
      </header>
      <fieldset className="space-y-3" disabled={pending}>
        {page === 'restore' &&
          snapshot.removedProjects?.map((p) => (
            <Button
              key={p.id}
              variant="ghost"
              className="w-full justify-between"
              onClick={() => void perform({ kind: 'restore' }, p.id)}
            >
              {p.name}
              <span>恢复</span>
            </Button>
          ))}
        {page === 'remove' && (
          <>
            <p>
              从所有设备移除此项目，关闭远程文件共享。保留磁盘文件、工作树和会话，可在项目栏恢复。
            </p>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => void perform({ kind: 'remove' })}
            >
              确认移除
            </Button>
          </>
        )}
        {page === 'settings' && (
          <>
            <div className="flex gap-1">
              {icons.map((icon, i) => (
                <Button
                  key={icon}
                  size="icon-sm"
                  aria-label={['文件夹', '代码', '文档', '应用', '网站', '图层'][i]}
                  variant={style.icon === icon ? 'secondary' : 'ghost'}
                  onClick={() => set({ ...style, icon })}
                >
                  <ProjectIcon style={{ ...style, icon }} />
                </Button>
              ))}
            </div>
            <div className="flex gap-1">
              {tones.map((tone, i) => (
                <Button
                  key={tone}
                  size="xs"
                  className={colors[tone]}
                  variant={style.tone === tone ? 'secondary' : 'ghost'}
                  onClick={() => set({ ...style, tone })}
                >
                  {['默认', '强调', '绿色', '橙色', '红色'][i]}
                </Button>
              ))}
            </div>
            <Button size="sm" onClick={() => void perform({ kind: 'style', style })}>
              保存外观
            </Button>
            {root && (
              <div className="space-y-2 border-t border-border pt-3 text-xs">
                <p>主工作区</p>
                <p className="select-text break-all text-muted-foreground">{root.path}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void window.nexus.selectDirectory().then(
                      (v) => selectPath(v ?? ''),
                      (e) => fail(explain(e))
                    )
                  }
                >
                  重新关联目录
                </Button>
                {path && (
                  <>
                    <p className="break-all">{path}</p>
                    <p>
                      仅用于重新定位同一项目。保留历史，不移动文件，关闭远程共享。请先关闭原目录终端。
                    </p>
                    <Button
                      size="sm"
                      onClick={() => void perform({ kind: 'relocate', previous: root.path, path })}
                    >
                      确认更换路径
                    </Button>
                  </>
                )}
              </div>
            )}
          </>
        )}
        {page === 'sessions' && (
          <>
            <div className="flex gap-1">
              {[false, true].map((a) => (
                <Button
                  size="sm"
                  key={String(a)}
                  variant={a === archived ? 'secondary' : 'ghost'}
                  onClick={() => {
                    toggle(a)
                    select([])
                  }}
                >
                  {a ? '已归档' : '当前会话'}
                </Button>
              ))}
            </div>
            <Input
              aria-label="筛选会话"
              placeholder="搜索工作树或会话"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                select([])
              }}
            />
            <div className="max-h-64 overflow-y-auto">
              {!sessions.length && (
                <p className="py-4 text-center text-xs text-muted-foreground">暂无会话</p>
              )}
              {sessions.map((s) => (
                <label
                  key={s.id}
                  className="flex h-8 items-center gap-2 rounded-lg px-2 text-xs hover:bg-accent"
                >
                  <input
                    type="checkbox"
                    disabled={s.locked}
                    checked={selection.includes(s.id)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...selection, s.id]
                          : selection.filter((x) => x !== s.id)
                      )
                    }
                  />
                  <span className="truncate">{s.label}</span>
                  {s.locked && '任务中'}
                </label>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  select(
                    selection.length
                      ? []
                      : sessions
                          .filter((s) => !s.locked)
                          .slice(0, 500)
                          .map((s) => s.id)
                  )
                }
              >
                {selection.length ? '清空选择' : '全选可用会话'}
              </Button>
              <Button
                size="sm"
                disabled={!selection.length}
                onClick={() =>
                  void perform({ kind: 'sessions', ids: selection, archive: !archived })
                }
              >
                {archived ? '恢复' : '归档'} ({selection.length})
              </Button>
            </div>
          </>
        )}
      </fieldset>
      {error && (
        <p className="mt-3 text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </dialog>
  )
}

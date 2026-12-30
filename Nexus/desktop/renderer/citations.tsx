import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type RefObject,
  type ReactNode
} from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  citations,
  citationText,
  maxCitations,
  type Citation,
  type CitationDocument,
  type LineRange
} from '../../protocol/citations'
import { AddCitation, CitationChip } from './citation-chips'
import { explain } from './session-state'

type Draft = { key: string; items: Citation[]; pending?: boolean; error?: string }
type Props = {
  hostId?: string
  workspaceId?: string
  sessionId?: string
  disabled?: boolean
  children: ReactNode
}
type Source = Pick<Citation, 'path' | 'kind'>
type Attachment = {
  items: Citation[]
  clear: () => void
  pending: boolean
  button: ReactNode
  chips: ReactNode
  dropProps: HTMLAttributes<HTMLElement>
  drag: (item: Source) => HTMLAttributes<HTMLElement>
  attachFile?: (path: string) => void
  select?: (path: string, document: CitationDocument, range: LineRange) => void
}

const transferType = 'application/x-nexus-citation'
const empty: Attachment = {
  items: [],
  clear: () => {},
  pending: false,
  button: null,
  chips: null,
  dropProps: {},
  drag: () => ({})
}
const Context = createContext<Attachment>(empty)
export const useCitations = () => useContext(Context)

function load(key: string, hostId?: string, workspaceId?: string): Draft {
  if (key) {
    try {
      const result = citations.safeParse(JSON.parse(localStorage.getItem(key) ?? '[]'))
      if (
        result.success &&
        result.data.every((item) => item.hostId === hostId && item.workspaceId === workspaceId)
      ) {
        return { key, items: result.data }
      }
    } catch {
      return { key, items: [], error: '本地引用读取失败，请重新添加' }
    }
  }
  return { key, items: [] }
}

export function CitationProvider({ hostId, workspaceId, sessionId, disabled, children }: Props) {
  const key =
    hostId && workspaceId && sessionId ? `citations.${hostId}.${workspaceId}.${sessionId}` : ''
  const [drafts, setDrafts] = useState<Map<string, Draft>>(() => new Map())
  const pendingKeys = useRef(new Set<string>())
  const draft = useMemo(
    () => drafts.get(key) ?? load(key, hostId, workspaceId),
    [drafts, key, hostId, workspaceId]
  )
  const value = useMemo(
    () =>
      controls(
        draft,
        hostId,
        workspaceId,
        disabled,
        (next) => setDrafts((previous) => new Map(previous).set(key, next)),
        pendingKeys
      ),
    [draft, hostId, workspaceId, disabled, key]
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

function controls(
  draft: Draft,
  hostId: string | undefined,
  workspaceId: string | undefined,
  disabled: boolean | undefined,
  setState: (next: Draft) => void,
  pendingKeys: RefObject<Set<string>>
): Attachment {
  const key = draft.key
  const drag = new Map<string, Source>()
  if (!hostId || !workspaceId || !key) {
    return empty
  }
  const scope = { hostId, workspaceId }
  const { items } = draft
  const pending = !!draft.pending
  const blocked = pending || !!disabled
  function save(next: Citation[]) {
    if (next.length) {
      localStorage.setItem(key, JSON.stringify(next))
    } else {
      localStorage.removeItem(key)
    }
    setState({ key, items: next })
  }
  async function add(source: Source, doc?: CitationDocument, range?: LineRange) {
    if (blocked || pendingKeys.current.has(key)) {
      return
    }
    pendingKeys.current.add(key)
    setState({ key, items, pending: true })
    try {
      const file = doc ?? (await window.nexus.files(scope.workspaceId, source))
      if (file.kind !== source.kind) {
        throw new Error('文件不可用')
      }
      const item = { ...scope, path: source.path, kind: source.kind, digest: file.digest, range }
      citationText(file, item)
      const next = items.filter(
        (ref) =>
          ref.path !== item.path ||
          ref.kind !== item.kind ||
          (ref.digest === item.digest &&
            (ref.range?.start !== range?.start || ref.range?.end !== range?.end))
      )
      if (next.length >= maxCitations) {
        throw new Error(`最多引用 ${maxCitations} 处`)
      }
      save([...next, item])
    } catch (e) {
      setState({ key, items, error: explain(e) })
    } finally {
      pendingKeys.current.delete(key)
    }
  }
  const attachFile = (path: string) => void add({ kind: 'read', path })
  return {
    attachFile: blocked ? undefined : attachFile,
    pending,
    items,
    clear: () => {
      if (
        !items.length ||
        pendingKeys.current.has(key) ||
        JSON.stringify(load(key, hostId, workspaceId).items) !== JSON.stringify(items)
      ) {
        return
      }
      save([])
    },
    drag: (source) => ({
      draggable: !blocked,
      onDragStart: (event) => {
        const token = crypto.randomUUID()
        drag.clear()
        drag.set(token, source)
        event.dataTransfer.effectAllowed = 'copy'
        event.dataTransfer.setData(transferType, token)
      },
      onDragEnd: () => drag.clear()
    }),
    dropProps: {
      onDragOver: (event) => {
        if (!event.dataTransfer.types.includes(transferType)) {
          return
        }
        event.preventDefault()
        event.dataTransfer.dropEffect = blocked ? 'none' : 'copy'
      },
      onDrop: (event) => {
        if (!event.dataTransfer.types.includes(transferType)) {
          return
        }
        event.preventDefault()
        const source = drag.get(event.dataTransfer.getData(transferType))
        drag.clear()
        if (source) {
          void add(source)
        }
      }
    },
    select: blocked
      ? undefined
      : (path, doc, range) => void add({ path, kind: doc.kind }, doc, range),
    button: <AddCitation key={key} {...scope} disabled={blocked} select={attachFile} />,
    chips: (items.length > 0 || draft.error) && (
      <div className="mb-2 flex max-h-24 flex-wrap items-center gap-1.5 overflow-auto">
        {items.map((item) => (
          <CitationChip
            key={JSON.stringify(item)}
            item={item}
            remove={() => {
              if (!blocked) {
                save(items.filter((o) => o !== item))
              }
            }}
          />
        ))}
        {draft.error && (
          <p
            role="alert"
            className="flex max-w-full items-center gap-1 text-xs text-destructive wrap-anywhere"
          >
            {draft.error}
            <Button
              size="icon-sm"
              variant="ghost"
              className="size-5"
              aria-label="关闭引用提示"
              onClick={() => setState({ key, items })}
            >
              <X className="size-3" />
            </Button>
          </p>
        )}
      </div>
    )
  }
}

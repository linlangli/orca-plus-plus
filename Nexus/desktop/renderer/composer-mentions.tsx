import { botGroupMentions } from '../../core/shared/bots/bot-group-mentions'
import { integrationOptions, MentionList, type Option } from './mention-list'
import {
  useLayoutEffect,
  useRef,
  useEffect,
  useId,
  useState,
  type KeyboardEvent,
  type RefObject
} from 'react'
import { AtSign } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Snapshot, Session } from '../../protocol'
import { codexBotId } from '../../protocol/bots'
import { useFileSearch } from './file-search'
import type { Integration } from '../../protocol/integrations'

import { explain } from './session-state'

type Props = {
  draft: string
  change: (text: string) => void
  input: RefObject<HTMLTextAreaElement | null>
  session: Session
  snapshot: Snapshot
  choose: (id: string) => void
  perform: (task: () => Promise<void>) => Promise<void>
  limited: boolean
  local: boolean
  disabled: boolean
  attachFile?: (path: string) => void
  attached: boolean
  chat: boolean
}
export function useComposerMentions({
  draft,
  change,
  input,
  session,
  snapshot,
  choose,
  perform,
  limited,
  local,
  disabled,
  attachFile,
  attached,
  chat
}: Props) {
  const uid = useId()
  const cursor = useRef<number | null>(null)
  useLayoutEffect(() => {
    const at = cursor.current
    if (at === null) {
      return
    }
    cursor.current = null
    input.current?.focus()
    input.current?.setSelectionRange(at, at)
  }, [draft, input])
  const [caret, track] = useState(-1)
  const [index, highlight] = useState(0)
  const [items, load] = useState<Integration[]>()
  const [error, fail] = useState('')
  const [dismissed, hide] = useState(false)
  const match =
    !disabled &&
    caret >= 0 &&
    caret <= draft.length &&
    draft.slice(0, caret).match(/(?:^|[\s，。！？：、]|(?<=[\p{Script=Han}]))([@$#])([^\s@$#]*)$/u)
  const trigger = match && match[1]
  const query = ((match && match[2]) || '').toLowerCase()
  const start = match ? caret - match[2].length - 1 : caret
  const open =
    !!trigger &&
    !dismissed &&
    (local || trigger === '@') &&
    !(trigger === '@' && query.startsWith('mcp:')) &&
    !(trigger === '#' && /^(?:[0-9]+|")/.test(query))
  const searchFiles = open && trigger === '@' && !!attachFile
  const filesOnly = searchFiles && query.startsWith('/')
  const files = useFileSearch(
    snapshot.hostId,
    searchFiles ? session.workspaceId : undefined,
    filesOnly ? query.slice(1) : query
  )
  const pending = searchFiles && !files
  const integrations = open && local && trigger !== '@' && !(limited && trigger === '#')
  useEffect(() => {
    if (!integrations) {
      return
    }
    load(undefined)
    fail('')
    let live = true
    void window.nexus.integrations({ kind: 'list', session: session.id }).then(
      (view) => {
        if (live) {
          load(view.items.filter((e) => e.active && e.enabled))
        }
      },
      (e) => {
        if (live) {
          fail(explain(e))
        }
      }
    )
    return () => {
      live = false
    }
  }, [integrations, session.id])
  const close = () => {
    hide(true)
    highlight(0)
  }
  function locate(el: HTMLTextAreaElement) {
    track(el.selectionStart === el.selectionEnd ? el.selectionStart : -1)
    highlight(0)
  }
  function update(el: HTMLTextAreaElement) {
    locate(el)
    hide(false)
    change(el.value)
  }
  function put(text: string) {
    const el = input.current
    if (!el || disabled) {
      return
    }
    const left = draft.slice(0, start)
    const right = draft.slice(caret)
    const prefix =
      left + (left && !/\s$/.test(left) ? ' ' : '') + text + (/^\s/.test(right) ? '' : ' ')
    if ((prefix + right).length > 24000) {
      fail('草稿过长，无法插入')
      return
    }
    close()
    cursor.current = prefix.length
    change(prefix + right)
  }
  function handoff(id: string, review: boolean, from = start, to = caret) {
    const text = (draft.slice(0, from) + draft.slice(to)).trim()
    close()
    void perform(async () => {
      if (attached) {
        throw new Error('图片与文件引用不会跨会话转发，请先移除附件或引用')
      }
      let target = id
      if (review) {
        const result = await window.nexus.project(session.workspaceId, {
          kind: 'invite',
          botId: id
        })
        if (!result.sessionId) {
          throw new Error('无法创建评审会话')
        }
        target = result.sessionId
      } else if (id === codexBotId && !snapshot.sessions.some((s) => s.id === id)) {
        target = await window.nexus.newChat('codex')
      }
      const key = `draft.${snapshot.hostId}.${target}`
      if (text) {
        const previous = localStorage.getItem(key)
        const next = previous ? [previous, text].join('\n\n') : text
        if (next.length > 24000) {
          throw new Error('目标会话草稿过长，请先整理草稿')
        }
        localStorage.setItem(key, next)
      }
      change('')
      choose(target)
    })
  }
  const options: Option[] = []
  const bots = snapshot.sessions.filter(
    (s) =>
      (s.botAvatar !== undefined || s.id === codexBotId) && s.id !== session.id && !s.botDisabled
  )
  const builtIn = local && session.id !== codexBotId && !bots.some((b) => b.id === codexBotId)
  const named = bots.map((b) => ({ id: b.id, name: b.title }))
  if (builtIn) {
    named.unshift({ id: codexBotId, name: 'Codex' })
  }
  const leading =
    !open && draft.trimStart().startsWith('@') && !draft.trimStart().startsWith('@mcp:')
      ? botGroupMentions(draft, named, [], /^(?:$|[\s，。！？：,:;!?)]|\.(?:\s|$))/u).filter(
          (m) => m.leading
        )
      : []
  const address = leading.length === 1 && leading[0].match === 'member' ? leading[0] : undefined
  const recipient = address && named.find((b) => b.id === address.ids[0])
  const transfer = address && recipient && (
    <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
      <Button
        size="xs"
        disabled={disabled}
        variant="secondary"
        onClick={() => handoff(recipient.id, false, address.start, address.end)}
      >
        转到 @{recipient.name} 草稿
      </Button>
      {local && !chat && recipient.id !== codexBotId && (
        <Button
          size="xs"
          disabled={disabled}
          variant="ghost"
          onClick={() => handoff(recipient.id, true, address.start, address.end)}
        >
          新建只读评审
        </Button>
      )}
      <span>直接发送仍在当前会话</span>
    </div>
  )
  if (open && trigger === '@' && !filesOnly) {
    if (builtIn && 'codex'.includes(query)) {
      options.push({
        id: codexBotId,
        name: 'Codex',
        type: 'Bot',
        detail: '专属对话',
        pick: () => handoff(codexBotId, false)
      })
    }
    for (const b of bots) {
      if (!b.title.toLowerCase().includes(query)) {
        continue
      }
      const direct: Option = {
        id: b.id,
        name: b.title,
        bot: b,
        type: 'Bot',
        detail: '专属对话',
        pick: () => handoff(b.id, false)
      }
      options.push(direct)
      if (local && !chat && b.botAvatar !== undefined) {
        direct.review = () => handoff(b.id, true)
      }
    }
  }
  if (integrations) {
    options.push(...integrationOptions(items, trigger, query, put))
  }
  if (searchFiles && attachFile) {
    for (const path of files?.paths ?? []) {
      const slash = path.lastIndexOf('/')
      options.push({
        id: `file:${path}`,
        name: path.slice(slash + 1),
        type: 'File',
        detail: slash === -1 ? './' : path.slice(0, slash + 1),
        pick: () => {
          close()
          cursor.current = start
          change(draft.slice(0, start) + draft.slice(caret))
          attachFile(path)
        }
      })
    }
  }
  const selected = options.length ? index % options.length : 0
  function keyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!open || e.nativeEvent.isComposing || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) {
      return false
    }
    if (e.key === 'Escape') {
      close()
    } else if (!options.length) {
      if (e.key !== 'Enter' || (!filesOnly && !pending && (!integrations || items || error))) {
        return false
      }
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = (selected + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
      highlight(next)
      document.getElementById(uid + next)?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Tab' || e.key === 'Enter') {
      if (!e.repeat) {
        options[selected].pick()
      }
    } else {
      return false
    }
    e.preventDefault()
    e.stopPropagation()
    return true
  }
  const menu = (
    <MentionList
      {...{ uid, open, options, selected, limited, local, trigger: trigger || '' }}
      error={searchFiles ? (files?.status ?? '') : trigger === '@' ? '' : error}
      fileMode={filesOnly ? 'only' : searchFiles ? 'mixed' : undefined}
      pending={pending || (integrations && !items)}
    />
  )
  const button = (
    <Button
      variant="ghost"
      size="icon-sm"
      title={attachFile ? '选择机器人或引用文件' : '选择机器人'}
      aria-label={attachFile ? '选择机器人或引用文件' : '选择机器人'}
      disabled={disabled}
      onClick={() => {
        const el = input.current
        if (!el) {
          return
        }
        const left = draft.slice(0, el.selectionStart)
        const next = `${left + (left && !/\s$/.test(left) ? ' ' : '')}@`
        const value = next + draft.slice(el.selectionEnd)
        if (value.length > 24000) {
          return
        }
        cursor.current = next.length
        change(value)
        track(next.length)
        highlight(0)
        hide(false)
      }}
    >
      <AtSign />
    </Button>
  )
  return {
    button,
    transfer,
    menu,
    keyDown,
    update,
    locate,
    close,
    aria: open
      ? {
          'aria-controls': uid,
          'aria-activedescendant': options.length ? uid + selected : undefined
        }
      : {}
  }
}

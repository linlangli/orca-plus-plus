import { useState } from 'react'
import { citationLabel, citations, type Citation } from '../../protocol/citations'
import { imageInputs } from '../../protocol/images'
import type { Session } from '../../protocol'

export function useBranchImages(
  session: Session,
  urls: string[] | undefined,
  missing: boolean,
  refs: Citation[],
  oldRefs: boolean
) {
  const [withRefs, selectRefs] = useState(true)
  const [include, toggle] = useState(true)
  const [role, inherit] = useState(true)
  const name = session.roleName ?? (session.botAvatar !== undefined ? session.title : undefined)
  const images = include && urls?.length ? urls : undefined
  return {
    images,
    refs: withRefs ? refs : [],
    roleFrom: name && role ? session.id : undefined,
    blocked: (missing && include) || (oldRefs && withRefs),
    controls: (
      <div className="space-y-2">
        {oldRefs ? (
          <label className="flex items-center gap-2 text-status-warning-foreground">
            <input
              type="checkbox"
              checked={!withRefs}
              onChange={(e) => selectRefs(!e.target.checked)}
            />
            旧引用无法恢复，确认仅保留文字描述
          </label>
        ) : (
          !!refs.length && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={withRefs}
                onChange={(e) => selectRefs(e.target.checked)}
              />
              重新核对并引用 {refs.map(citationLabel).join('、')}
            </label>
          )
        )}
        {name && (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={role} onChange={(e) => inherit(e.target.checked)} />
            沿用「{name}」的当前角色指令
          </label>
        )}
        {missing ? (
          <label className="flex items-center gap-2 text-status-warning-foreground">
            <input type="checkbox" checked={!include} onChange={(e) => toggle(!e.target.checked)} />
            原图不可用，确认仅使用文字。可通过编辑分支补图。
          </label>
        ) : (
          !!urls?.length && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={include} onChange={(e) => toggle(e.target.checked)} />
              随消息携带 {urls.length} 张图片
              {urls.map((url, i) => (
                <img
                  key={url}
                  src={url}
                  alt={`图片 ${i + 1}`}
                  className="size-9 rounded-md object-cover"
                />
              ))}
            </label>
          )
        )}
      </div>
    )
  }
}

export function draftImages(key: string) {
  try {
    return imageInputs.parse(JSON.parse(localStorage.getItem(key) ?? '[]'))
  } catch {
    return []
  }
}

export function draftReferences(key: string) {
  try {
    return citations.parse(JSON.parse(localStorage.getItem(key) ?? '[]'))
  } catch {
    return []
  }
}
export function stripReferences(draft: string, items: Citation[]) {
  const suffix = `\n\n引用 · ${items.map(citationLabel).join('、')}`
  return items.length && draft.endsWith(suffix) ? draft.slice(0, -suffix.length) : draft
}

import { z } from 'zod'
import { maxPathLength, type FileResult } from './files'

const row = z.number().int().positive()
const range = z.strictObject({ start: row, end: row }).refine((v) => v.end >= v.start)
export type LineRange = z.infer<typeof range>
export const maxCitations = 6
export const citationBudget = 24000
export const citations = z
  .array(
    z.strictObject({
      hostId: z.uuid(),
      workspaceId: z.uuid(),
      path: z.string().min(1).max(maxPathLength),
      kind: z.enum(['read', 'diff']),
      digest: z.string().regex(/^[a-f0-9]{64}$/),
      range: range.optional()
    })
  )
  .max(maxCitations)
export type Citation = z.infer<typeof citations>[number]
export type CitationDocument = Extract<FileResult, { kind: 'read' | 'diff' }>

export function citationLines(text: string) {
  return text.replaceAll('\r\n', '\n').replace(/\n$/, '').split('\n')
}

export function citationLabel(item: Citation) {
  const { start, end } = item.range ?? {}
  const span = start ? `:${start}${end === start ? '' : `–${end}`}` : ''
  return `${item.path}${item.kind === 'diff' ? ' · 差异' : ''}${span}`
}

export function citationText(document: CitationDocument, item: Citation) {
  if (document.redacted) {
    throw new Error('文件已隐藏疑似凭据，无法引用')
  }
  if (document.digest !== item.digest || document.kind !== item.kind) {
    throw new Error(`${item.path} 已改变，请刷新后重新引用`)
  }
  let text = document.content
  if (item.range) {
    const lines = citationLines(text)
    if (item.range.end > lines.length) {
      throw new Error('选区已失效，请重新选择')
    }
    text = lines.slice(item.range.start - 1, item.range.end).join('\n')
  }
  if (!text) {
    throw new Error('没有可引用的内容')
  }
  if (text.length > citationBudget) {
    throw new Error('引用过长，请在右栏选取较短的片段')
  }
  return text
}

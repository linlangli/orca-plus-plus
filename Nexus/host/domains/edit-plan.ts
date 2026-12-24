import { createTwoFilesPatch, OMIT_HEADERS } from 'diff'
import type { EditReview } from '../../protocol/edits'
import {
  operation,
  sameFile,
  type TextChange,
  type ChangeLog,
  type FileImage
} from '../storage/change-log'
import { editableMode, readState, reconcileText, validateText } from './guarded-text'

function patch(path: string, a: FileImage, b: FileImage) {
  const text = createTwoFilesPatch(path, path, a?.text ?? '', b?.text ?? '', undefined, undefined, {
    timeout: 160,
    context: 3,
    headerOptions: OMIT_HEADERS
  })
  if (text === undefined) {
    throw new Error('差异过大，无法确认本次变更')
  }
  return text
}

type FileReview = EditReview['files'][number]
type Writer = ReturnType<ChangeLog['writer']>

function oneSharedLine(base: string, left: string, right: string) {
  const rows = base.split('\n')
  const a = left.split('\n')
  const b = right.split('\n')
  if (rows.length !== a.length || rows.length !== b.length) {
    return false
  }
  const updated = rows.filter((line, i) => line !== a[i] || line !== b[i])
  return updated.length === 1 && left !== right
}

function applyStep({ before, after }: TextChange, current: FileImage): FileImage | undefined {
  if (!before) {
    return current ? undefined : after
  }
  if (!current || (before.mode && before.mode !== current.mode)) {
    return undefined
  }
  if (!after) {
    return before.text === current.text ? null : undefined
  }
  const text = reconcileText(before.text, after.text, current.text)
  return text === null || text === current.text ? undefined : { text, mode: current.mode }
}

export async function planFile(
  root: string,
  changes: TextChange[],
  writer: Writer,
  proposalSession?: string,
  replaceRevision?: number
) {
  const first = changes[0]
  const { path, before } = first
  const current: FileImage = await readState(root, path)
  const file: FileReview = { path, operation: operation(first), patch: '' }
  const knownWriter =
    writer &&
    current &&
    writer.after?.revision === current.revision &&
    sameFile(writer.after, current)
  if (before?.text !== current?.text) {
    file.concurrent = patch(path, before, current)
    if (knownWriter) {
      file.lastWriter = writer.title
    }
  }
  let next: FileImage = current
  for (const step of changes) {
    const combined = applyStep(step, next)
    if (
      combined === undefined &&
      proposalSession &&
      knownWriter &&
      writer.sessionId !== proposalSession &&
      before &&
      current &&
      step.after &&
      sameFile(writer.before, before) &&
      before.mode === current.mode &&
      oneSharedLine(before.text, current.text, step.after.text)
    ) {
      file.replaceRevision = writer.revision
      if (replaceRevision === writer.revision) {
        next = step.after
        break
      }
      file.conflict = '两个会话修改了同一行。可保留磁盘内容，或先预览采用本会话后的差异。'
    }
    if (combined === undefined) {
      file.conflict ??= !step.before
        ? '目标路径已被占用，无法覆盖现有文件'
        : !current
          ? '原文件已不存在，请重新核对'
          : !step.after
            ? '文件已被修改，无法删除'
            : '相同行、权限或无法确认的区域有修改，请重新核对'
      file.patch = patch(path, step.before, step.after)
      return { file }
    }
    next = combined
  }
  const change = { path, before: current, after: next }
  file.operation = operation(change)
  if (sameFile(current, next)) {
    file.conflict = '本轮没有可单独应用的净变更'
    return { file }
  }
  if (current && !next && current.revision !== before?.revision) {
    file.conflict = '文件版本已改变，无法确认删除对象'
    return { file }
  }
  if (current && next && current.mode !== next.mode) {
    file.conflict = '文件权限已变化，请手动核对'
    return { file }
  }
  editableMode(next?.mode ?? current?.mode)
  if (next) {
    validateText(next.text)
  }
  file.patch = patch(path, current, next)
  return { file, change }
}

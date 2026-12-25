import { isAbsolute, normalize, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readRecord } from '../../../../src/main/codex/app-server/codex-item-field-readers'
import { allowed } from '../../domains/guarded-file'
import { editableMode, readState, validateText } from '../../domains/guarded-text'
import { sameFile, type FileImage, type TextChange } from '../../storage/change-log'
import type { AgentInput } from './codex'

type Frame = Record<string, unknown>
type Entry = { before?: FileImage; diff?: Frame }
type Call = { raw: Frame; files: Map<string, Entry>; kind?: unknown; title?: unknown }

function projectPath(root: string, value: unknown) {
  if (typeof value !== 'string' || !value) {
    return
  }
  const file = value.startsWith('file:') ? fileURLToPath(value) : value
  if (file.split(/[/\\]/).includes('..')) {
    return
  }
  const path = (isAbsolute(file) ? relative(root, file) : normalize(file)).split(sep).join('/')
  return allowed(path) ? path : undefined
}

function replacement(text: string, args: Frame) {
  const old =
    args.TargetContent ??
    args.OldString ??
    args.OldText ??
    args.oldString ??
    args.old_string ??
    args.oldText ??
    args.old_text
  const next =
    args.ReplacementContent ??
    args.NewString ??
    args.NewText ??
    args.newString ??
    args.new_string ??
    args.newText ??
    args.new_text
  if (typeof old !== 'string' || !old || typeof next !== 'string') {
    return
  }
  const i = text.indexOf(old)
  if (i === -1 || i !== text.lastIndexOf(old)) {
    return
  }
  const changed = text.slice(0, i) + next + text.slice(i + old.length)
  validateText(changed)
  return changed
}

function expected(call: Call, before: FileImage, diff?: Frame) {
  if (diff) {
    if (
      diff.oldText !== undefined &&
      diff.oldText !== (before?.text ?? null) &&
      !(before === null && diff.oldText === '')
    ) {
      return
    }
    if (typeof diff.newText === 'string' || diff.newText === null) {
      return diff.newText
    }
    return
  }
  if (call.files.size !== 1) {
    return
  }
  const raw = call.raw
  if (call.kind === 'delete' || /^delete_file\b/i.test(String(call.title))) {
    return null
  }
  const text = raw.CodeContent ?? raw.Content ?? raw.content ?? raw.FileContent
  if (typeof text === 'string') {
    return text
  }
  if (!before) {
    return
  }
  const edits = raw.ReplacementChunks ?? raw.Edits ?? raw.edits
  if (!Array.isArray(edits)) {
    return replacement(before.text, raw)
  }
  if (edits.length > 100) {
    return
  }
  let value = before.text
  for (const part of edits) {
    const next = replacement(value, readRecord(part))
    if (next === undefined) {
      return
    }
    value = next
  }
  return value
}

// Serialize ACP updates with permission replies so the CLI cannot write before capture.
export class AgyEdits {
  private calls = new Map<string, Call>()
  private queue = Promise.resolve()
  private skipped = false
  private count = 0
  constructor(
    private input: AgentInput,
    private record: (change: TextChange) => void
  ) {}
  update(tool: Frame, permission?: boolean) {
    this.queue = this.queue
      .then(() => this.track(tool, permission))
      .catch(() => {
        this.skipped = true
      })
    return this.queue
  }
  private async track(tool: Frame, permission?: boolean) {
    const id = tool.toolCallId
    if (typeof id !== 'string') {
      return
    }
    if (permission === false) {
      this.calls.delete(id)
      return
    }
    const diffs = Array.isArray(tool.content)
      ? tool.content.map(readRecord).filter((c) => c.type === 'diff')
      : []
    const prior = this.calls.get(id)
    if (tool.kind === 'execute' || tool.kind === 'read') {
      this.calls.delete(id)
      return
    }
    const kind = tool.kind ?? prior?.kind
    const args = readRecord(tool.rawInput)
    const hasTarget =
      typeof args.TargetFile === 'string' ||
      (typeof (args.Path ?? args.path ?? args.file_path) === 'string' &&
        ('Content' in args || 'content' in args || 'OldString' in args || 'old_string' in args))
    if (
      !prior &&
      !hasTarget &&
      !diffs.length &&
      kind !== 'edit' &&
      kind !== 'delete' &&
      !/^(?:write_to_file|write_file|edit_file|multi_edit|(?:multi_)?replace_file_content|delete_file)\b/i.test(
        String(tool.title)
      )
    ) {
      return
    }
    if (!prior && this.calls.size >= 32) {
      this.skipped = true
      return
    }
    const call: Call = prior ?? { files: new Map(), raw: {} }
    this.calls.set(id, call)
    call.kind = kind
    call.title = tool.title ?? call.title
    const raw = { ...call.raw, ...args }
    call.raw = raw
    const add = (value: unknown, diff?: Frame) => {
      const path = projectPath(this.input.cwd, value)
      if (!path || (call.files.size >= 16 && !call.files.has(path))) {
        this.skipped = true
        return
      }
      const item = call.files.get(path) ?? {}
      if (diff) {
        item.diff = diff
      }
      call.files.set(path, item)
    }
    for (const diff of diffs) {
      add(diff.path, diff)
    }
    const path =
      raw.TargetFile ?? raw.FilePath ?? raw.Path ?? raw.path ?? raw.file_path ?? raw.filePath
    if (path) {
      add(path)
    }
    if (!call.files.size && Array.isArray(tool.locations)) {
      for (const location of tool.locations) {
        add(readRecord(location).path)
      }
    }
    if (permission !== true && (tool.status === 'completed' || tool.status === 'failed')) {
      this.calls.delete(id)
      await this.finish(call, tool.status === 'completed')
      return
    }
    for (const [path, item] of call.files) {
      if (item.before === undefined || permission) {
        item.before = undefined
        try {
          item.before = await readState(this.input.cwd, path)
        } catch {
          this.skipped = true
        }
      }
    }
  }
  private async finish(call: Call, completed: boolean) {
    if (!call.files.size && completed) {
      this.skipped = true
    }
    for (const [path, item] of call.files) {
      try {
        const before = item.before
        if (before === undefined || this.count >= 32) {
          this.skipped = true
          continue
        }
        const after = await readState(this.input.cwd, path)
        const proposed = expected(call, before, item.diff)
        if (sameFile(before, after)) {
          if (completed && proposed !== (after?.text ?? null)) {
            this.skipped = true
          }
          continue
        }
        if (proposed !== (after?.text ?? null) || (before && after && before.mode !== after.mode)) {
          this.skipped = true
          continue
        }
        editableMode(after?.mode ?? before?.mode)
        this.record({ path, before, after })
        this.count++
      } catch {
        this.skipped = true
      }
    }
  }
  async drain() {
    await this.queue
    for (const call of this.calls.values()) {
      await this.finish(call, false)
    }
    if (this.skipped) {
      this.input.onEvent(
        'notice',
        '部分 Antigravity 文件变更无法安全核对，未纳入本轮撤销，请检查项目文件。'
      )
    }
  }
}

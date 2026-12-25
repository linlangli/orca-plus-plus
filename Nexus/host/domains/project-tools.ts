import { z } from 'zod'
import { redactString } from '../../../src/shared/observability/redactor'
import { maxPathLength, maxFileBytes } from '../../protocol/files'
import type { TextChange } from '../storage/change-log'
import { newFileMode, readState, validateText } from './guarded-text'

const path = z.string().min(1).max(maxPathLength)
const read = z.strictObject({ path })
const edit = read.extend({
  old_text: z.string().min(1).max(maxFileBytes),
  new_text: z.string().max(maxFileBytes)
})
const create = read.extend({ content: z.string().max(maxFileBytes) })
const functionTool = (
  name: string,
  description: string,
  schema: typeof read | typeof edit | typeof create
) => ({
  type: 'function',
  name,
  description,
  inputSchema: z.toJSONSchema(schema, { target: 'draft-7' }),
  deferLoading: false
})
export const projectTools = [
  functionTool(
    'nexus_read_file',
    'Read an existing UTF-8 file relative to this workspace before editing. Remember the exact content for this turn.',
    read
  ),
  functionTool(
    'nexus_edit_file',
    'Propose one exact unique old_text replacement in the file just read with nexus_read_file. The host applies the session approval policy. Re-read before another change.',
    edit
  ),
  functionTool(
    'nexus_create_file',
    'Propose a new UTF-8 text file in an existing directory. Never overwrites a file. Subject to the session approval policy.',
    create
  ),
  functionTool(
    'nexus_delete_file',
    'Propose removal of the exact file read by nexus_read_file in this turn. Subject to the session approval policy. No directories.',
    read
  )
]
type Reply = { success: boolean; text: string }
export type ProjectTool = (name: string, args: unknown) => Promise<Reply>

export function projectTool(
  root: string,
  notice: (text: string) => void,
  approve: (proposal: TextChange) => Promise<boolean>
): ProjectTool {
  const captures = new Map<string, NonNullable<Awaited<ReturnType<typeof readState>>>>()
  let count = 0
  async function propose(change: TextChange) {
    if (count >= 8) {
      return { success: false, text: 'This turn has reached its limit of eight approved edits.' }
    }
    const ok = await approve(change)
    if (ok) {
      count++
    }
    return {
      success: ok,
      text: ok
        ? 'Edit applied and verified.'
        : 'Edit declined or unconfirmed. Do not retry or bypass review.'
    }
  }
  return async (name, args) => {
    try {
      if (name === 'nexus_read_file') {
        const { path } = read.parse(args)
        if (captures.size >= 12 && !captures.has(path)) {
          throw new Error('too many files')
        }
        captures.delete(path)
        const state = await readState(root, path)
        if (!state) {
          return { success: false, text: 'File does not exist.' }
        }
        captures.set(path, state)
        notice(`读取 · ${redactString(path)}`)
        return { success: true, text: state.text }
      }
      if (name === 'nexus_create_file') {
        const { path, content } = create.parse(args)
        validateText(content)
        if (await readState(root, path)) {
          return { success: false, text: 'File already exists. Do not overwrite it.' }
        }
        return await propose({ path, before: null, after: { text: content, mode: newFileMode } })
      }
      if (name === 'nexus_edit_file' || name === 'nexus_delete_file') {
        const request = name === 'nexus_edit_file' ? edit.parse(args) : undefined
        const path = request?.path ?? read.parse(args).path
        const before = captures.get(path)
        captures.delete(path)
        if (before === undefined) {
          return { success: false, text: 'Read this file with nexus_read_file in this turn first.' }
        }
        if (!request) {
          return await propose({ path, before, after: null })
        }
        const { old_text: old, new_text: next } = request
        const index = before.text.indexOf(old)
        if (index === -1 || index !== before.text.lastIndexOf(old) || old === next) {
          return {
            success: false,
            text: 'Expected a unique exact match and a changed replacement. Read the file again.'
          }
        }
        const text = before.text.slice(0, index) + next + before.text.slice(index + old.length)
        validateText(text)
        return await propose({ path, before, after: { text, mode: before.mode } })
      }
    } catch {
      return {
        success: false,
        text: 'This file cannot be read or changed safely. Check the workspace path, text and permissions.'
      }
    }
    return { success: false, text: 'Unknown project tool.' }
  }
}

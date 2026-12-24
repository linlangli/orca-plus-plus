import { z } from 'zod'
import { redactString } from '../../../src/shared/observability/redactor'
import { maxPathLength, maxFileBytes } from '../../protocol/files'
import type { TextChange } from '../storage/change-log'
import { readGuarded, validateText } from './guarded-text'

const path = z.string().min(1).max(maxPathLength)
const read = z.strictObject({ path })
const edit = read.extend({
  old_text: z.string().min(1).max(maxFileBytes),
  new_text: z.string().max(maxFileBytes)
})
const functionTool = (name: string, description: string, schema: typeof read | typeof edit) => ({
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
    'Propose one exact unique old_text replacement in the file just read with nexus_read_file. The user reviews the diff before it can take effect. Re-read before another change.',
    edit
  )
]
type Reply = { success: boolean; text: string }
export type ProjectTool = (name: string, args: unknown) => Promise<Reply>

export function projectTool(
  root: string,
  notice: (text: string) => void,
  approve: (proposal: TextChange) => Promise<boolean>
): ProjectTool {
  const captures = new Map<string, string>()
  let count = 0
  return async (name, args) => {
    try {
      if (name === 'nexus_read_file') {
        const { path } = read.parse(args)
        if (captures.size >= 12 && !captures.has(path)) {
          throw new Error('too many files')
        }
        const text = await readGuarded(root, path)
        captures.set(path, text)
        notice(`读取 · ${redactString(path)}`)
        return { success: true, text }
      }
      if (name === 'nexus_edit_file') {
        const { path, old_text: old, new_text: next } = edit.parse(args)
        const before = captures.get(path)
        captures.delete(path)
        if (before === undefined) {
          return { success: false, text: 'Read this file with nexus_read_file in this turn first.' }
        }
        const index = before.indexOf(old)
        if (index === -1 || index !== before.lastIndexOf(old) || old === next) {
          return {
            success: false,
            text: 'Expected a unique exact match and a changed replacement. Read the file again.'
          }
        }
        if (count >= 8) {
          return {
            success: false,
            text: 'This turn has reached its limit of eight approved edits.'
          }
        }
        const after = before.slice(0, index) + next + before.slice(index + old.length)
        validateText(after)
        const ok = await approve({ path, before, after })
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
    } catch {
      return {
        success: false,
        text: 'This file cannot be read or changed safely. Check the workspace path, text and permissions.'
      }
    }
    return { success: false, text: 'Unknown project tool.' }
  }
}

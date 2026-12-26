import type { Journal } from '../storage/journal'
import { folder } from './runs'
import { createHash } from 'node:crypto'
import { runProcess } from '../../core/packages/process-host/src/run-process'
import { runWithGitWorktreeOperationLock } from '../../core/shared/git/worktrees/git-worktree-operation-lock'
import { allowed, read, checkRoot } from './guarded-file'
import { readState, writeState, newFileMode } from './guarded-text'
import { ripgrep } from './files'
import { workGit } from './workbench-git'
import type { WorkAction, WorkResult } from '../../protocol/workbench'

async function search(root: string, query: string) {
  const result = await runProcess({
    program: ripgrep,
    cwd: root,
    args: [
      '--no-config',
      '--no-follow',
      '--no-ignore-parent',
      '--no-ignore-global',
      '--glob',
      '!.git',
      '--glob',
      '!node_modules',
      '--glob',
      '!.nexus-edit-*',
      '--max-filesize',
      '128K',
      '--files-with-matches',
      '--null',
      '--path-separator',
      '/',
      '--fixed-strings',
      '-i',
      '--',
      query,
      '.'
    ],
    timeoutMs: 8000,
    maxOutputBytes: 256 * 1024
  })
  if (result.timedOut || (!result.outputTruncated && result.code !== 0 && result.code !== 1)) {
    throw new Error('搜索未完成，请检查目录权限')
  }
  const paths = result.stdout
    .split('\0')
    .slice(0, -1)
    .map((p) => (p.startsWith('./') ? p.slice(2) : p))
    .filter(allowed)
  const hits = []
  for (const path of paths.slice(0, 100)) {
    const file = await read(root, path).catch(() => null)
    if (!file || file.redacted) {
      continue
    }
    const lines = file.content.split('\n')
    for (const [i, line] of lines.entries()) {
      const start = line.toLowerCase().indexOf(query.toLowerCase())
      if (start === -1) {
        continue
      }
      hits.push({
        path,
        line: i + 1,
        text: line.slice(Math.max(0, start - 40), start + 110).trim()
      })
      if (hits.length === 100) {
        return { hits, truncated: true }
      }
    }
  }
  return { hits, truncated: !!result.outputTruncated || paths.length > 100 }
}
export async function workFiles(
  journal: Journal,
  id: string,
  a: WorkAction,
  writing: () => boolean
): Promise<WorkResult> {
  const root = journal.fileRoot(id)
  function verify() {
    if (folder(root) !== root || journal.fileRoot(id) !== root || writing()) {
      throw new Error('工作树状态已变化，请稍后再试')
    }
  }
  verify()
  await checkRoot(root)
  if (a.kind === 'find') {
    return search(root, a.query)
  }
  return runWithGitWorktreeOperationLock(root, undefined, async () => {
    verify()
    if (a.kind === 'create') {
      await writeState(root, a.path, null, { text: a.text, mode: newFileMode })
      return { message: '已创建' }
    }
    if (a.kind === 'edit' || a.kind === 'rename' || a.kind === 'delete') {
      const current = await readState(root, a.path)
      if (!current || createHash('sha256').update(current.text).digest('hex') !== a.stamp) {
        throw new Error('文件已变化，请刷新并核对最新内容')
      }
      if (a.kind === 'rename') {
        await writeState(root, a.to, null, current)
        try {
          await writeState(root, a.path, current, null)
        } catch {
          throw new Error('目标文件已创建，原文件发生变化，已保留两个版本')
        }
      } else {
        await writeState(
          root,
          a.path,
          current,
          a.kind === 'delete' ? null : { text: a.text, mode: current.mode }
        )
      }
      return { message: '已完成' }
    }
    return workGit(root, a)
  })
}

import { runProcess } from '../../core/packages/process-host/src/run-process'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { devNull } from 'node:os'
import { dirname, join } from 'node:path'
import { maxFileBytes } from '../../protocol/files'

export class GitPreviewError extends Error {}

export async function git(
  root: string,
  args: string[],
  allowMissing = false,
  maxOutputBytes = 1024 * 1024,
  timeoutMs = 5000
) {
  const result = await runProcess({
    timeoutMs,
    killOnOutputLimit: true,
    program: 'git',
    cwd: dirname(process.execPath),
    args: [
      '-C',
      root,
      '--git-dir=.git',
      '--work-tree=.',
      '--no-optional-locks',
      '--no-pager',
      '--literal-pathspecs',
      '--no-replace-objects',
      '-c',
      'core.fsmonitor=',
      '-c',
      `core.hooksPath=${devNull}`,
      '-c',
      'core.untrackedCache=false',
      '-c',
      'gc.auto=0',
      '-c',
      'maintenance.auto=false',
      '-c',
      'submodule.recurse=false',
      ...args
    ],
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      LC_ALL: 'C',
      GIT_TERMINAL_PROMPT: '0',
      GIT_NO_LAZY_FETCH: '1',
      GIT_ALLOW_PROTOCOL: '',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: devNull,
      GIT_ATTR_NOSYSTEM: '1'
    },
    maxOutputBytes,
    captureStdoutAsBytes: true
  })
  if (result.outputTruncated) {
    throw new GitPreviewError('Git 数据过大，暂不支持预览')
  }
  if (
    result.timedOut ||
    (result.code !== 0 && !(allowMissing && result.code === 1)) ||
    !result.stdoutBytes
  ) {
    throw new GitPreviewError('无法安全读取 Git 数据')
  }
  return result.stdoutBytes
}

export async function repository(root: string) {
  const marker = join(root, '.git')
  const info = await lstat(marker).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') {
      return null
    }
    throw error
  })
  if (!info) {
    return false
  }
  if (info.isFile() && info.size < 8192) {
    const gitdir = (await git(root, ['rev-parse', '--absolute-git-dir'])).toString().trimEnd()
    const backlink = join(gitdir, 'gitdir')
    const stat = await lstat(backlink)
    if (
      !stat.isFile() ||
      stat.size > 8192 ||
      (await realpath((await readFile(backlink, 'utf8')).trimEnd())) !== marker
    ) {
      throw new GitPreviewError('无法验证 Git 工作树')
    }
  } else if (!info.isDirectory()) {
    throw new GitPreviewError('无效的 Git 目录')
  }
  // Even status may invoke a clean filter or fetch missing objects.
  const unsafe = await git(
    root,
    [
      'config',
      '--name-only',
      '--get-regexp',
      '^(filter\\..*\\.(clean|process)|extensions\\.partialclone|remote\\..*\\.promisor)$'
    ],
    true
  )
  if (unsafe.length) {
    throw new GitPreviewError('此仓库需要外部过滤器或按需拉取，已暂停差异预览')
  }
  return true
}

export async function readStatus(root: string) {
  if (!(await repository(root))) {
    return null
  }
  return await git(root, [
    'status',
    '--porcelain=v1',
    '-z',
    '--untracked-files=all',
    '--no-renames',
    '--ignore-submodules=all',
    '--',
    '.'
  ])
}

export async function readHeadBlob(root: string, path: string) {
  if (!(await repository(root))) {
    throw new GitPreviewError('无法预览该文件的变更')
  }
  const commit = (await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], true))
    .toString()
    .trim()
  if (!commit) {
    return Buffer.alloc(0)
  }
  const entry = (await git(root, ['ls-tree', '-lz', commit, '--', path])).toString()
  if (!entry) {
    return Buffer.alloc(0)
  }
  const match = /^100(?:644|755) blob ([a-f0-9]+) +(\d+)\t(.+)\0$/.exec(entry)
  if (!match || match[3] !== path || Number(match[2]) > maxFileBytes) {
    throw new GitPreviewError('原版本不是可预览的小型文本文件')
  }
  return git(root, ['cat-file', 'blob', match[1]], false, maxFileBytes + 1)
}

export async function readIndexBlob(root: string, path: string) {
  if (!(await repository(root))) {
    throw new GitPreviewError('没有 Git 暂存区')
  }
  const entry = (await git(root, ['ls-files', '-s', '-z', '--', path])).toString()
  if (!entry) {
    return Buffer.alloc(0)
  }
  const match = /^100(?:644|755) ([a-f0-9]+) 0\t([^\0]+)\0$/.exec(entry)
  if (!match || match[2] !== path) {
    throw new GitPreviewError('请先解决冲突或选择普通文件')
  }
  const length = Number((await git(root, ['cat-file', '-s', match[1]])).toString())
  if (!Number.isSafeInteger(length) || length > maxFileBytes) {
    throw new GitPreviewError('暂存文件过大')
  }
  return git(root, ['cat-file', 'blob', match[1]], false, maxFileBytes + 1)
}

import { runProcess } from '../../core/packages/process-host/src/run-process'
import { createTwoFilesPatch, OMIT_HEADERS } from 'diff'
import { opendir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { isMobileBinaryPath } from '../../core/main/runtime/files/mobile-file-kind'
import { sortDirEntries } from '../../core/shared/file-listing/file-name-sort'
import {
  allowed,
  checkPath,
  checkedPath,
  checkRoot,
  decodeText,
  PreviewError,
  read
} from './guarded-file'
import {
  prepareQuickOpenFiles,
  rankQuickOpenFilesWithTotalCount
} from '../../core/shared/quick-open/quick-open-path-search'
import {
  bundledRipgrepBinaryName,
  BUNDLED_RIPGREP_RESOURCE_DIR
} from '../../core/shared/ripgrep/bundled-ripgrep'
import {
  fileQuery,
  fileResult,
  maxEntries,
  maxFileResults,
  type FileChange,
  type FileQuery,
  type FileResult
} from '../../protocol/files'
import { readIndexBlob, readHeadBlob, readStatus, GitPreviewError } from './file-git'

async function list(root: string, path?: string): Promise<FileResult> {
  const directory = path ? await checkedPath(root, path) : root
  const entries = []
  let truncated = false
  let visited = 0
  for await (const entry of await opendir(directory)) {
    if (++visited > 5000 || entries.length === maxEntries) {
      truncated = true
      break
    }
    if (
      (!entry.isDirectory() && !entry.isFile()) ||
      !allowed(path ? `${path}/${entry.name}` : entry.name)
    ) {
      continue
    }
    entries.push({ name: entry.name, isDirectory: entry.isDirectory() })
  }
  return { kind: 'list', entries: sortDirEntries(entries), truncated }
}

const moduleDir = import.meta.dirname
const release = basename(moduleDir) === 'modules' ? dirname(moduleDir) : moduleDir
export const ripgrep = join(
  release,
  BUNDLED_RIPGREP_RESOURCE_DIR,
  bundledRipgrepBinaryName(process.platform)
)
async function scan(root: string) {
  const result = await runProcess({
    timeoutMs: 5000,
    killOnOutputLimit: true,
    program: ripgrep,
    cwd: root,
    maxOutputBytes: 4 * 1024 * 1024,
    args: [
      '--files',
      '--null',
      '--no-config',
      '--no-follow',
      '--no-ignore-parent',
      '--no-ignore-global',
      '--path-separator',
      '/',
      '--glob',
      '!node_modules',
      '--glob',
      '!.git',
      '--iglob',
      '!.nexus-edit-*'
    ]
  })
  if (result.timedOut || (!result.outputTruncated && result.code !== 0 && result.code !== 1)) {
    throw new PreviewError('无法完成文件搜索，请刷新后重试')
  }
  const paths = result.stdout.split('\0', 60001)
  const truncated = result.outputTruncated === true || paths.length > 60000
  paths.pop()
  return { files: prepareQuickOpenFiles(paths.filter(allowed)), truncated }
}

const pending = new Map<string, ReturnType<typeof scan>>()
async function search(root: string, query: string): Promise<FileResult> {
  const request = pending.get(root) ?? scan(root).finally(() => pending.delete(root))
  pending.set(root, request)
  const { files, truncated } = await request
  const { results, totalCount } = rankQuickOpenFilesWithTotalCount(query, files, maxFileResults)
  return {
    kind: 'search',
    paths: results.map((item) => item.path),
    truncated: truncated || totalCount > results.length
  }
}

function statusOf(code: string): FileChange['status'] {
  if (code.includes('U') || code === 'AA' || code === 'DD') {
    return 'conflict'
  }
  if (code.includes('D')) {
    return 'deleted'
  }
  if (code.includes('A') || code === '??') {
    return 'added'
  }
  return 'modified'
}

async function changes(root: string): Promise<FileResult> {
  const entries: FileChange[] = []
  const status = await readStatus(root)
  const isRepository = status !== null
  if (status) {
    for (const record of status.toString().split('\0')) {
      const path = record.slice(3)
      if (!allowed(path)) {
        continue
      }
      if (entries.length === maxEntries) {
        return { kind: 'changes', entries, truncated: true, isRepository }
      }
      entries.push({
        path,
        staged: ![' ', '?'].includes(record[0]),
        unstaged: record[1] !== ' ',
        status: statusOf(record.slice(0, 2))
      })
    }
  }
  return { kind: 'changes', entries, truncated: false, isRepository }
}

async function diff(root: string, path: string, scope?: 'index' | 'working') {
  checkPath(path)
  if (isMobileBinaryPath(path)) {
    throw new PreviewError('无法预览该文件的变更')
  }
  const current =
    scope === 'index'
      ? decodeText(await readIndexBlob(root, path))
      : await read(root, path).catch((error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') {
            return { content: '', redacted: false }
          }
          throw error
        })
  const previous = decodeText(
    await (scope === 'working' ? readIndexBlob : readHeadBlob)(root, path)
  )
  const patch = createTwoFilesPatch(
    path,
    path,
    previous.content,
    current.content,
    undefined,
    undefined,
    {
      context: 3,
      timeout: 150,
      headerOptions: OMIT_HEADERS,
      stripTrailingCr: true
    }
  )
  if (patch === undefined) {
    throw new PreviewError('差异计算超时，请在本地 Git 中查看')
  }
  const digest = createHash('sha256')
    .update(JSON.stringify([previous.content, current.content, patch]))
    .digest('hex')
  return { content: patch, redacted: previous.redacted || current.redacted, digest }
}

async function inspect(root: string, query: FileQuery): Promise<FileResult> {
  await checkRoot(root)
  switch (query.kind) {
    case 'list':
      return list(root, query.path)
    case 'read': {
      const file = await read(root, query.path)
      return {
        kind: 'read',
        ...file,
        digest: createHash('sha256').update(file.content).digest('hex')
      }
    }
    case 'diff':
      return { kind: 'diff', ...(await diff(root, query.path, query.scope)) }
    case 'changes':
      return changes(root)
    case 'search':
      return search(root, query.query)
  }
}

export async function inspectFiles(root: string, query: FileQuery): Promise<FileResult> {
  try {
    return fileResult.parse(await inspect(root, fileQuery.parse(query)))
  } catch (error) {
    if (error instanceof PreviewError || error instanceof GitPreviewError) {
      throw error
    }
    throw new Error('无法访问此工作区内容，请检查路径与权限后刷新')
  }
}

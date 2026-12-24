import { isUtf8 } from 'node:buffer'
import { runProcess } from '@orca/process-host'
import { createTwoFilesPatch, OMIT_HEADERS } from 'diff'
import { constants } from 'node:fs'
import { lstat, open, opendir, realpath } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join } from 'node:path'
import {
  isMobileBinaryPath,
  isSafeMobileRelativePath
} from '../../../src/main/runtime/files/mobile-file-kind'
import { sortDirEntries } from '../../../src/shared/file-listing/file-name-sort'
import { redactString } from '../../../src/shared/observability/redactor'
import {
  prepareQuickOpenFiles,
  rankQuickOpenFilesWithTotalCount
} from '../../../src/shared/quick-open/quick-open-path-search'
import {
  bundledRipgrepBinaryName,
  BUNDLED_RIPGREP_RESOURCE_DIR
} from '../../../src/shared/ripgrep/bundled-ripgrep'
import {
  fileQuery,
  fileResult,
  maxEntries,
  maxFileBytes,
  maxFileResults,
  maxPathLength,
  type FileChange,
  type FileQuery,
  type FileResult
} from '../../protocol/files'
import { readHeadBlob, readStatus, GitPreviewError } from './file-git'

const hidden =
  /^(?:\.git|\.hg|\.svn|\.ssh|\.gnupg|\.aws|\.kube|\.docker|\.codex|\.claude|\.config|\.npmrc|\.netrc|\.git-credentials|\.pypirc|\.yarnrc|\.env|\.envrc|\.secrets?|credentials?|secrets?|id_(?:rsa|dsa|ecdsa|ed25519)|auth|cookies?)(?:\.|$)|\.(?:pem|p12|pfx|key|keystore|jks|sqlite|db)$/i
const reserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i

function allowed(path: string) {
  return (
    path.length <= maxPathLength &&
    isSafeMobileRelativePath(path) &&
    !/[\\:\p{Cc}\uFFFD]/u.test(path) &&
    path
      .split('/')
      .every((part) => !/[. ]$/.test(part) && !hidden.test(part) && !reserved.test(part))
  )
}

class PreviewError extends Error {}
function checkPath(path: string) {
  if (!allowed(path)) {
    throw new PreviewError('路径不可用或包含受保护的文件')
  }
}

async function checkedPath(root: string, path: string) {
  checkPath(path)
  let current = root
  for (const part of path.split('/')) {
    current = join(current, part)
    if ((await lstat(current)).isSymbolicLink()) {
      throw new PreviewError('不读取符号链接')
    }
  }
  if ((await realpath(current)) !== current) {
    throw new PreviewError('路径已改变，请刷新')
  }
  return current
}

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

function decodeText(bytes: Buffer) {
  if (bytes.length > maxFileBytes) {
    throw new PreviewError('暂不预览超过 128 KiB 的文件')
  }
  if (!isUtf8(bytes)) {
    throw new PreviewError('仅支持 UTF-8 文本文件')
  }
  const content = bytes.toString('utf8')
  if (/[^\P{Cc}\t\r\n]/u.test(content)) {
    throw new PreviewError('仅支持 UTF-8 文本文件')
  }
  if (content.replace(/\n$/, '').split('\n', 5001).length > 5000) {
    throw new PreviewError('暂不预览超过 5,000 行的文件')
  }
  const safe = redactString(content)
  return { content: safe, redacted: safe !== content }
}

async function read(root: string, path: string) {
  const file = await checkedPath(root, path)
  const before = await lstat(file)
  if (!before.isFile() || before.nlink !== 1 || isMobileBinaryPath(path)) {
    throw new PreviewError('仅支持普通文本文件')
  }
  if (before.size > maxFileBytes) {
    throw new PreviewError('暂不预览超过 128 KiB 的文件')
  }
  const flags =
    process.platform === 'win32'
      ? constants.O_RDONLY
      : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  const handle = await open(file, flags)
  try {
    const after = await handle.stat()
    if (
      !after.isFile() ||
      after.nlink !== 1 ||
      after.ino !== before.ino ||
      after.dev !== before.dev ||
      (await realpath(file)) !== file
    ) {
      throw new PreviewError('文件已改变，请刷新')
    }
    const buffer = Buffer.alloc(maxFileBytes + 1)
    let offset = 0
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset)
      if (!bytesRead) {
        break
      }
      offset += bytesRead
    }
    return decodeText(buffer.subarray(0, offset))
  } finally {
    await handle.close()
  }
}

const moduleDir = import.meta.dirname
const release = basename(moduleDir) === 'modules' ? dirname(moduleDir) : moduleDir
const ripgrep = join(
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
      '!.git'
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
      entries.push({ path, status: statusOf(record.slice(0, 2)) })
    }
  }
  return { kind: 'changes', entries, truncated: false, isRepository }
}

async function diff(root: string, path: string) {
  checkPath(path)
  if (isMobileBinaryPath(path)) {
    throw new PreviewError('无法预览该文件的变更')
  }
  const current = await read(root, path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') {
      return { content: '', redacted: false }
    }
    throw error
  })
  const previous = decodeText(await readHeadBlob(root, path))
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
  return { content: patch, redacted: previous.redacted || current.redacted }
}

async function inspect(root: string, query: FileQuery): Promise<FileResult> {
  if (!isAbsolute(root) || (await realpath(root)) !== root || !(await lstat(root)).isDirectory()) {
    throw new PreviewError('工作区已改变，请重新打开')
  }
  switch (query.kind) {
    case 'list':
      return list(root, query.path)
    case 'read':
      return { kind: 'read', ...(await read(root, query.path)) }
    case 'diff':
      return { kind: 'diff', ...(await diff(root, query.path)) }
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

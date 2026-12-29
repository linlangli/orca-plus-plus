import { isUtf8 } from 'node:buffer'
import { constants, type BigIntStats } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import {
  isMobileBinaryPath,
  isSafeMobileRelativePath
} from '../../core/main/runtime/files/mobile-file-kind'
import { redactString } from '../../core/shared/observability/redactor'
import { maxFileBytes, maxPathLength } from '../../protocol/files'

const hidden =
  /^(?:\.git|\.hg|\.svn|\.ssh|\.gnupg|\.aws|\.kube|\.docker|\.codex|\.claude|\.config|\.npmrc|\.netrc|\.git-credentials|\.pypirc|\.yarnrc|\.env|\.envrc|\.secrets?|credentials?|secrets?|id_(?:rsa|dsa|ecdsa|ed25519)|auth|cookies?)(?:\.|$)|\.(?:pem|p12|pfx|key|keystore|jks|sqlite|db)$/i
const reserved = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i

export function allowed(path: string) {
  return (
    path.length <= maxPathLength &&
    path.isWellFormed() &&
    isSafeMobileRelativePath(path) &&
    !/[\\:\p{Cc}\uFFFD]/u.test(path) &&
    path
      .split('/')
      .every(
        (part) =>
          !/[. ]$/.test(part) &&
          !/^\.nexus(?:[.-]|$)/i.test(part) &&
          !hidden.test(part) &&
          !reserved.test(part)
      )
  )
}

export class PreviewError extends Error {}
export function checkPath(path: string) {
  if (!allowed(path)) {
    throw new PreviewError('路径不可用或包含受保护的文件')
  }
}

export async function checkedPath(root: string, path: string) {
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

export async function missingLeaf(file: string) {
  try {
    await lstat(file)
    return false
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      throw error
    }
    await checkRoot(dirname(file))
    return true
  }
}

export async function editTarget(root: string, path: string) {
  await checkRoot(root)
  checkPath(path)
  if (isMobileBinaryPath(path)) {
    throw new PreviewError('仅支持普通文本文件')
  }
  const separator = path.lastIndexOf('/')
  if (separator !== -1) {
    await checkedPath(root, path.slice(0, separator))
  }
  return join(root, path)
}

export async function checkRoot(root: string) {
  if (
    !isAbsolute(root) ||
    /[/\\]\.nexus-edit-/i.test(root) ||
    (await realpath(root)) !== root ||
    !(await lstat(root)).isDirectory()
  ) {
    throw new PreviewError('工作区已改变，请重新打开')
  }
}

export function sameVersion(left: BigIntStats, right: BigIntStats) {
  return (
    left.dev === right.dev &&
    left.ino === right.ino &&
    left.size === right.size &&
    left.mode === right.mode &&
    left.uid === right.uid &&
    left.gid === right.gid &&
    left.mtimeNs === right.mtimeNs &&
    right.nlink === 1n
  )
}

export function exceedsLineLimit(text: string) {
  return text.replace(/\n$/, '').split('\n', 5001).length > 5000
}

export function decodeText(bytes: Buffer) {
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
  if (exceedsLineLimit(content)) {
    throw new PreviewError('暂不预览超过 5,000 行的文件')
  }
  const safe = redactString(content)
  return { content: safe, redacted: safe !== content }
}

export async function read(root: string, path: string) {
  const { content, redacted } = await readSnapshot(await checkedPath(root, path))
  return { content, redacted }
}

export async function readSnapshot(file: string) {
  if (isMobileBinaryPath(file)) {
    throw new PreviewError('仅支持普通文本文件')
  }
  const { stat, bytes } = await readRegularFile(file, maxFileBytes, '暂不预览超过 128 KiB 的文件')
  return { stat, ...decodeText(bytes) }
}

export async function readRegularFile(file: string, limit: number, oversized: string) {
  const before = await lstat(file, { bigint: true })
  if (!before.isFile() || before.nlink !== 1n) {
    throw new PreviewError('仅支持普通文件')
  }
  if (before.size > limit) {
    throw new PreviewError(oversized)
  }
  const flags =
    process.platform === 'win32'
      ? constants.O_RDONLY
      : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  const handle = await open(file, flags)
  try {
    const after = await handle.stat({ bigint: true })
    if (!after.isFile() || !sameVersion(before, after) || (await realpath(file)) !== file) {
      throw new PreviewError('文件已改变，请刷新')
    }
    const buffer = Buffer.alloc(Number(after.size) + 1)
    let offset = 0
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset)
      if (!bytesRead) {
        break
      }
      offset += bytesRead
    }
    const latest = await lstat(file, { bigint: true })
    if (
      !sameVersion(after, latest) ||
      after.ctimeNs !== latest.ctimeNs ||
      BigInt(offset) !== latest.size
    ) {
      throw new PreviewError('文件已改变，请刷新')
    }
    return { stat: latest, bytes: buffer.subarray(0, offset) }
  } finally {
    await handle.close()
  }
}

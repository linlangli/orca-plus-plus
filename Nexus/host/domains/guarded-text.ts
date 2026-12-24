import { constants, type BigIntStats } from 'node:fs'
import {
  access,
  link,
  lstat,
  mkdtemp,
  open,
  realpath,
  rename,
  rmdir,
  unlink
} from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { getDiskBaselineSignature } from '../../../src/shared/file-write/disk-baseline-signature'
import { compareDiskWritePrecondition } from '../../../src/shared/file-write/file-write-disk-precondition'
import { maxFileBytes } from '../../protocol/files'
import {
  checkRoot,
  checkedPath,
  decodeText,
  PreviewError,
  readSnapshot,
  sameVersion
} from './guarded-file'

export { reconcileText } from './guarded-merge'

function checkedContent({ content, redacted }: { content: string; redacted: boolean }) {
  if (redacted) {
    throw new PreviewError('内容疑似包含凭据，无法通过工作台编辑')
  }
  if (content.includes('\uFFFD')) {
    throw new PreviewError('文件包含无法安全往返的字符')
  }
  return content
}

export function validateText(text: string) {
  if (!text.isWellFormed() || Buffer.byteLength(text) > maxFileBytes) {
    throw new PreviewError('仅支持 128 KiB 以内的有效 UTF-8 文本')
  }
  checkedContent(decodeText(Buffer.from(text, 'utf8')))
}

async function inspect(root: string, path: string) {
  await checkRoot(root)
  const file = await checkedPath(root, path)
  const snapshot = await readSnapshot(file)
  return { file, content: checkedContent(snapshot), stat: snapshot.stat }
}

export async function readGuarded(root: string, path: string): Promise<string> {
  try {
    return (await inspect(root, path)).content
  } catch (error) {
    if (error instanceof PreviewError) {
      throw error
    }
    throw new Error('无法读取，请确认文件存在、路径及访问权限正确')
  }
}

async function prepare(file: string, source: BigIntStats, next: string) {
  const handle = await open(file, 'wx', 0o600)
  try {
    await handle.writeFile(next, 'utf8')
    await handle.chmod(Number(source.mode & 0o777n))
    await handle.sync()
    const temp = await handle.stat({ bigint: true })
    if (temp.uid !== source.uid || temp.gid !== source.gid || temp.mode !== source.mode) {
      throw new PreviewError('无法保留原文件的所有者和权限，已取消写入')
    }
    return temp
  } finally {
    await handle.close()
  }
}

function stale() {
  return new PreviewError('文件版本已变化，未覆盖新内容，请重新预览')
}

// Publish with an exclusive link. A normal rename would silently replace a concurrent editor's save.
async function replace(file: string, expected: string, next: string, source: BigIntStats) {
  if ((source.mode & 0o7000n) !== 0n || (source.mode & 0o222n) === 0n) {
    throw new PreviewError('只读或带有特殊权限的文件无法编辑')
  }
  await access(file, constants.W_OK)
  const stage = await mkdtemp(join(dirname(file), '.nexus-edit-'))
  const candidate = join(stage, '.nexus-next')
  const backup = join(stage, basename(file))
  let moved = false
  let published = false
  try {
    if ((await realpath(stage)) !== stage) {
      throw stale()
    }
    const future = await prepare(candidate, source, next)
    // Probe hard link support before moving any original bytes.
    const probe = join(stage, '.nexus-probe')
    await link(candidate, probe)
    await unlink(probe)
    const current = await readSnapshot(file)
    if (
      !sameVersion(source, current.stat) ||
      current.stat.ctimeNs !== source.ctimeNs ||
      current.content !== expected
    ) {
      throw stale()
    }
    await rename(file, backup)
    moved = true
    const displaced = await readSnapshot(backup)
    if (!sameVersion(source, displaced.stat) || displaced.content !== expected) {
      throw stale()
    }
    await link(candidate, file)
    published = true
    await unlink(candidate)
    const installed = await readSnapshot(file)
    const last = await lstat(backup, { bigint: true })
    if (
      !sameVersion(future, installed.stat) ||
      installed.content !== next ||
      !sameVersion(displaced.stat, last) ||
      last.ctimeNs !== displaced.stat.ctimeNs
    ) {
      throw stale()
    }
    await unlink(backup)
    moved = false
  } catch (error) {
    if (moved && !published) {
      try {
        await link(backup, file)
        await unlink(backup)
        moved = false
      } catch {
        // A concurrent creator owns the name. Leave the original recoverable.
      }
    }
    if (moved) {
      throw new PreviewError(`写入期间文件发生变化，请手动核对工作区与保留的原文件 ${backup}`)
    }
    throw error
  } finally {
    if (!published) {
      await unlink(candidate).catch(() => {})
    }
    await rmdir(stage).catch(() => {})
  }
}

export async function writeGuarded(
  root: string,
  path: string,
  expected: string,
  next: string
): Promise<void> {
  validateText(next)
  try {
    const { file, content, stat } = await inspect(root, path)
    const precondition = {
      expectedSignature: getDiskBaselineSignature(expected),
      requireLosslessUtf8: true
    }
    const outcome = compareDiskWritePrecondition(precondition, content, next)
    if (content !== expected || (outcome !== null && outcome !== 'identical')) {
      throw stale()
    }
    if (outcome !== 'identical') {
      await replace(file, expected, next, stat)
    }
  } catch (error) {
    if (error instanceof PreviewError) {
      throw error
    }
    throw new Error('无法安全写入，请检查目录权限、文件状态和硬链接支持')
  }
}

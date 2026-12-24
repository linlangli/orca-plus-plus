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
import type { FileImage } from '../storage/change-log'
import {
  decodeText,
  editTarget,
  missingLeaf,
  PreviewError,
  readSnapshot,
  sameVersion
} from './guarded-file'

export { reconcileText } from './guarded-merge'
export const newFileMode = process.platform === 'win32' ? 0o666 : 0o600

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

function revision(stat: BigIntStats) {
  return [stat.dev, stat.ino, stat.ctimeNs, stat.mtimeNs, stat.size].join('.')
}

async function inspect(file: string) {
  if (await missingLeaf(file)) {
    return null
  }
  const snapshot = await readSnapshot(file)
  const { stat } = snapshot
  return {
    stat,
    image: {
      text: checkedContent(snapshot),
      mode: Number(stat.mode & 0o7777n),
      revision: revision(stat)
    }
  }
}
type Source = Awaited<ReturnType<typeof inspect>>

export async function readState(root: string, path: string) {
  try {
    const source = await inspect(await editTarget(root, path))
    return source?.image ?? null
  } catch (error) {
    if (error instanceof PreviewError) {
      throw error
    }
    throw new Error('无法读取，请确认父目录存在、路径及访问权限正确')
  }
}

async function prepare(file: string, source: Source, next: NonNullable<FileImage>) {
  const handle = await open(file, 'wx', 0o600)
  try {
    await handle.writeFile(next.text, 'utf8')
    await handle.chmod(next.mode)
    await handle.sync()
    const temp = await handle.stat({ bigint: true })
    if (
      Number(temp.mode & 0o7777n) !== next.mode ||
      (source && (temp.uid !== source.stat.uid || temp.gid !== source.stat.gid))
    ) {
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

async function displace(file: string, backup: string, source: NonNullable<Source>) {
  const current = await readSnapshot(file)
  if (
    !sameVersion(source.stat, current.stat) ||
    current.stat.ctimeNs !== source.stat.ctimeNs ||
    current.content !== source.image.text
  ) {
    throw stale()
  }
  await rename(file, backup)
}

async function verify(file: string, expected: string, stat: BigIntStats) {
  const { stat: actual, content } = await readSnapshot(file)
  if (!sameVersion(stat, actual) || content !== expected) {
    throw stale()
  }
  return actual
}

export function editableMode(mode?: number) {
  if (!mode || !Number.isInteger(mode) || mode < 0 || mode > 0o777 || (mode & 0o600) !== 0o600) {
    throw new PreviewError('仅可编辑所有者可读写且不带特殊权限的文件')
  }
  return mode
}

// Exclusive links keep a concurrent save intact during both publication and recovery.
async function publish(file: string, source: Source, next: FileImage) {
  const mode = editableMode(next?.mode ?? source?.image.mode)
  if (source) {
    await access(file, constants.W_OK)
  }
  const stage = await mkdtemp(join(dirname(file), '.nexus-edit-'))
  const candidate = join(stage, '.nexus-next')
  const backup = join(stage, basename(file))
  let moved = false
  let published = false
  try {
    if ((await realpath(stage)) !== stage) {
      throw stale()
    }
    const future = await prepare(candidate, source, next ?? { text: '', mode })
    let original: BigIntStats | undefined
    let installed: string | undefined
    if (source) {
      // A failed delete must be able to restore the original without replacing another file.
      const probe = join(stage, '.nexus-probe')
      await link(candidate, probe)
      await unlink(probe)
      await displace(file, backup, source)
      moved = true
      original = await verify(backup, source.image.text, source.stat)
    }
    if (next) {
      await link(candidate, file)
      published = true
      await unlink(candidate)
      installed = revision(await verify(file, next.text, future))
    } else if (!(await missingLeaf(file))) {
      throw stale()
    }
    if (original) {
      const last = await lstat(backup, { bigint: true })
      if (!sameVersion(original, last) || last.ctimeNs !== original.ctimeNs) {
        throw stale()
      }
      await unlink(backup)
      moved = false
    }
    return installed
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

function shouldWrite(current: FileImage, expected: FileImage, next: FileImage) {
  if (!expected || !current) {
    if (expected || current || !next) {
      throw stale()
    }
    return true
  }
  if (
    expected.mode !== current.mode ||
    expected.text !== current.text ||
    (expected.revision !== undefined && expected.revision !== current.revision)
  ) {
    throw stale()
  }
  if (!next) {
    return true
  }
  const precondition = {
    expectedSignature: getDiskBaselineSignature(expected.text),
    requireLosslessUtf8: true
  }
  const outcome = compareDiskWritePrecondition(precondition, current.text, next.text)
  if (current.mode !== next.mode || (outcome !== null && outcome !== 'identical')) {
    throw stale()
  }
  return outcome !== 'identical'
}

export async function writeState(root: string, path: string, expected: FileImage, next: FileImage) {
  if (next) {
    validateText(next.text)
  }
  try {
    const file = await editTarget(root, path)
    const source = await inspect(file)
    if (shouldWrite(source?.image ?? null, expected, next)) {
      return await publish(file, source, next)
    }
    return source?.image.revision
  } catch (error) {
    if (error instanceof PreviewError) {
      throw error
    }
    throw new Error('无法安全写入，请检查目录权限、文件状态和硬链接支持')
  }
}

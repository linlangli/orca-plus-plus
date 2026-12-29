import { realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, isAbsolute, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readRasterImageDimensions } from '../../core/shared/file-preview/raster-image-dimensions'
import { checkedPath, PreviewError, readRegularFile } from './guarded-file'

function localPath(source: string) {
  if (/^file:/i.test(source)) {
    const url = new URL(source)
    if (url.hostname) {
      throw new PreviewError('不读取网络共享路径')
    }
    return fileURLToPath(url)
  }
  return decodeURIComponent(source)
}

function inside(root: string, file: string) {
  const path = relative(root, file)
  if (!isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`)) {
    return path.split(sep).join('/')
  }
}

async function imagePath(root: string, source: string, local: boolean) {
  const file = localPath(source)
  if (/^[/\\]{2}|[\p{Cc}]|(?:^|[/\\])\.\.(?:[/\\]|$)/u.test(file)) {
    throw new PreviewError('图片路径不可用')
  }
  if (!isAbsolute(file)) {
    return checkedPath(
      root,
      file
        .split(sep)
        .join('/')
        .replace(/^(\.\/)+/, '')
    )
  }
  const path = inside(root, file)
  if (path) {
    return checkedPath(root, path)
  }
  if (local) {
    // macOS exposes the same temporary directory as /var/... and /private/var/....
    for (const temp of new Set([tmpdir(), ...(process.platform === 'darwin' ? ['/tmp'] : [])])) {
      const canonical = await realpath(temp)
      const child = inside(temp, file) ?? inside(canonical, file)
      if (child) {
        return checkedPath(canonical, child)
      }
    }
  }
  throw new PreviewError('图片位于可预览范围之外')
}

function format(bytes: Buffer) {
  if (bytes[0] === 0x89) {
    return 'png'
  }
  if (bytes[0] === 0xff) {
    return 'jpeg'
  }
  if (bytes[0] === 0x47) {
    return 'gif'
  }
  if (bytes[0] === 0x52) {
    return 'webp'
  }
}

export async function readReplyImage(root: string, source: string, local: boolean) {
  try {
    const file = await imagePath(root, source, local)
    const ext = extname(file).slice(1).toLowerCase()
    if (!['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
      throw new PreviewError('不支持此图片格式')
    }
    const { bytes } = await readRegularFile(
      file,
      local ? 5 * 1024 * 1024 : 3_000_000,
      local ? '图片超过 5 MiB' : '远程图片超过 3 MB'
    )
    const size = readRasterImageDimensions(bytes)
    const mime = format(bytes)
    if (!size || mime !== (ext === 'jpg' ? 'jpeg' : ext)) {
      throw new PreviewError('图片格式不正确')
    }
    if (size.width > 32768 || size.height > 32768 || size.width * size.height > 32 * 1024 * 1024) {
      throw new PreviewError('图片分辨率过高')
    }
    return `data:image/${mime};base64,${bytes.toString('base64')}`
  } catch (error) {
    if (error instanceof PreviewError) {
      throw error
    }
    throw new Error('图片已失效或不可访问')
  }
}

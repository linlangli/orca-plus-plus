import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { currentTarget } from './server-build-target.mjs'
import {
  nodeRuntimeAsset,
  nodeRuntimeExecutablePath,
  nodeRuntimeReleaseUrl
} from './node-runtime-pin.ts'
import { runProcess } from '../out/process.mjs'

function verified(file, hash) {
  return existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') === hash
}
const target = currentTarget()
const asset = nodeRuntimeAsset(target)
if (!asset) {
  throw new Error('不支持当前 Node 运行平台')
}
const out = join(import.meta.dirname, '../out/runtime')
mkdirSync(out, { recursive: true })
const binary = join(out, process.platform === 'win32' ? 'node.exe' : 'node')
if (!verified(binary, asset.executableSha256)) {
  const dir = mkdtempSync(join(tmpdir(), 'nexus-runtime-'))
  try {
    const member = nodeRuntimeExecutablePath(target, asset.archive)
    let source = process.env.NEXUS_NODE_BINARY || process.execPath
    if (!verified(source, asset.executableSha256)) {
      const archive = join(dir, asset.archive)
      const response = await fetch(nodeRuntimeReleaseUrl(asset.source, asset.archive), {
        signal: AbortSignal.timeout(180000)
      })
      if (!response.ok) {
        throw new Error(`Node 下载失败 ${response.status}`)
      }
      writeFileSync(archive, new Uint8Array(await response.arrayBuffer()))
      if (!verified(archive, asset.archiveSha256)) {
        throw new Error('Node 压缩包校验失败')
      }
      await runProcess({
        program: 'tar',
        args: ['-xf', archive, '-C', dir, member],
        timeoutMs: 90000
      })
      source = join(dir, member)
    }
    if (!verified(source, asset.executableSha256)) {
      throw new Error('Node 可执行文件校验失败')
    }
    copyFileSync(source, binary)
    if (!verified(binary, asset.executableSha256)) {
      rmSync(binary)
      throw new Error('Node 复制校验失败')
    }
    if (process.platform !== 'win32') {
      chmodSync(binary, 0o755)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

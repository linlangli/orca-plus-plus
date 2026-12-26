import { createRequire } from 'node:module'
import { cpSync, existsSync, chmodSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export function packagePty() {
  const pkg = dirname(createRequire(resolve('package.json')).resolve('node-pty/package.json'))
  const dest = resolve('out/main/pty')
  const arch = `${process.platform}-${process.arch}`
  const dir = [`build/orca-napi-${arch}`, 'build/Release', `prebuilds/${arch}`].find(
    (p) => existsSync(join(pkg, p, 'pty.node')) || existsSync(join(pkg, p, 'conpty.node'))
  )
  if (!dir) {
    throw new Error('缺少当前平台的 node-pty 构建产物')
  }
  rmSync(dest, { force: true, recursive: true })
  cpSync(join(pkg, 'LICENSE'), join(dest, 'LICENSE'))
  cpSync(join(pkg, 'package.json'), join(dest, 'package.json'))
  cpSync(join(pkg, 'lib'), join(dest, 'lib'), {
    recursive: true,
    filter: (path) => !/(\.test\.js|\.map)$/.test(path)
  })
  const native = join(dest, 'build/Release')
  cpSync(join(pkg, dir), native, { recursive: true })
  if (process.platform === 'darwin') {
    chmodSync(join(native, 'spawn-helper'), 0o755)
  }
}

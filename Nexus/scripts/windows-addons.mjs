import { createRequire } from 'node:module'
import { join } from 'node:path'
import { cpSync } from 'node:fs'
import { runProcess } from '../out/process.mjs'

const gyp = createRequire(import.meta.url).resolve('node-gyp/bin/node-gyp.js')
for (const name of ['windows-security', 'windows-registry']) {
  const cwd = join(import.meta.dirname, '..', 'native', name)
  const result = await runProcess({
    program: process.execPath,
    args: [gyp, 'rebuild'],
    cwd,
    timeoutMs: 180000
  })
  if (result.code !== 0) {
    throw new Error(`编译 ${name} 失败 ${result.stderr}`)
  }
  const dest = join(import.meta.dirname, '../out/native', name)
  for (const file of ['index.js', 'package.json', 'build/Release']) {
    cpSync(join(cwd, file), join(dest, file), { recursive: true })
  }
}

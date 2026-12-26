import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { isBunCompiledExecutable } from './bun-compiled-executable'

/** `createRequire` anchored at the physical install dir in compiled Bun builds (never the baked build-host `__filename`). */
export function installSiblingRequire(fallbackFilename: string): NodeRequire {
  return createRequire(
    isBunCompiledExecutable() ? join(dirname(process.execPath), 'package.json') : fallbackFilename
  )
}

import { app } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export function isPersonalStableBuild(): boolean {
  return (
    process.platform === 'darwin' &&
    app.isPackaged &&
    typeof process.resourcesPath === 'string' &&
    existsSync(join(process.resourcesPath, 'orca-personal-stable'))
  )
}

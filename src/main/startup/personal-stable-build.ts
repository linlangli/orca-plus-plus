import { app } from 'electron'
import { basename } from 'node:path'

export function isPersonalStableBuild(): boolean {
  return (
    process.platform === 'darwin' &&
    app.isPackaged &&
    basename(process.execPath) === 'Orca Personal Stable'
  )
}

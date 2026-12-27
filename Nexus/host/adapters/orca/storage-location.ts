import { homedir } from 'node:os'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
export function storage() {
  const home = homedir()
  const base =
    process.platform === 'darwin'
      ? join(home, 'Library', 'Application Support')
      : process.platform === 'win32'
        ? process.env.APPDATA || join(home, 'AppData', 'Roaming')
        : process.env.XDG_CONFIG_HOME || join(home, '.config')
  return [join(base, 'orca-dev-local', 'stable'), join(base, 'orca'), join(base, 'Orca')].find(
    (path) => existsSync(join(path, 'orca-profile-index.json'))
  )
}

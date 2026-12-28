import { statSync } from 'node:fs'
import { join } from 'node:path'

export function profileStamp(home: string, extra: string) {
  return [join(home, 'auth.json'), join(home, 'config.toml'), extra]
    .map((name) => {
      const s = statSync(name, { bigint: true, throwIfNoEntry: false })
      return s ? [s.dev, s.ino, s.ctimeNs, s.size].join('.') : '-'
    })
    .join('/')
}

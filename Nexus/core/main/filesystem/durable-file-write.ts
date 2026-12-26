import { readdir, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

/** Reclaim crashed writers’ temps; age guards protect other instances, and same-PID files need owner exit. */
export async function removeStaleDurableWriteTempFiles(
  finalPath: string,
  options: { minimumAgeMs?: number; retiredOwner?: string } = {}
): Promise<void> {
  const directory = dirname(finalPath)
  const prefix = `${basename(finalPath)}.`
  const ownPrefix = `${prefix}${process.pid}.`
  const retiredOwnerSuffix =
    options.retiredOwner === undefined ? null : `.owner-${options.retiredOwner}.tmp`
  try {
    const names = await readdir(directory)
    await Promise.all(
      names
        .filter((name) => {
          if (!name.startsWith(prefix) || !name.endsWith('.tmp')) {
            return false
          }
          // The caller must await owner exit before reclaiming its current-process files.
          return retiredOwnerSuffix === null
            ? !name.startsWith(ownPrefix)
            : name.startsWith(ownPrefix) && name.endsWith(retiredOwnerSuffix)
        })
        .map(async (name) => {
          const path = join(directory, name)
          if (options.minimumAgeMs) {
            const info = await stat(path).catch(() => null)
            if (!info || Date.now() - info.mtimeMs < options.minimumAgeMs) {
              return
            }
          }
          await rm(path, { force: true }).catch(() => {})
        })
    )
  } catch {}
}

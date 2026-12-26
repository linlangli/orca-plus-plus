import { quotePosixShellUnlessPlain } from '../../shell/launch/shell-argument-quoting'
import { isBunCompiledExecutable } from '../../runtime/bun-compiled-executable'

export const ORCAD_RECLAIM_STALE_LOCK_FLAG = '--reclaim-stale-lock'
export const ORCAD_STALE_LOCK_DATA_ROOT_FLAG = '--data-root'

/** Managed hosts lack orca/orcad on PATH, so pasteable hints must name the holder’s runtime, entry and data root. */
export type OrcadReclaimHintRuntime = { execPath: string; entry: string | undefined }

export function orcadStaleLockReclaimCommand(
  dataRoot: string,
  runtime: OrcadReclaimHintRuntime | null
): string {
  const program =
    runtime?.entry && isBunCompiledExecutable(runtime.entry)
      ? quotePosixShellUnlessPlain(runtime.execPath)
      : runtime?.entry
        ? `${quotePosixShellUnlessPlain(runtime.execPath)} ${quotePosixShellUnlessPlain(runtime.entry)}`
        : 'orca serve'
  return `${program} ${ORCAD_RECLAIM_STALE_LOCK_FLAG} ${ORCAD_STALE_LOCK_DATA_ROOT_FLAG} ${quotePosixShellUnlessPlain(dataRoot)}`
}

export type WindowsSuspendedSpawn =
  | { ok: true; pid: number; process: unknown; brokeAway: boolean; assigned: boolean }
  | { ok: false; step: string; code: number }

/** Kill-on-close job exports of the patched windows-process-tree addon. */
export type WindowsJobObjectApi = {
  /** true adds BREAKAWAY_OK, so a member that asks for breakaway starts outside the job. */
  createKillOnCloseJob: (allowBreakaway?: boolean) => unknown
  assignProcessToJob: (job: unknown, pid: number) => boolean
  /** null when the process could not be opened. */
  isProcessInJob: (job: unknown, pid: number) => boolean | null
  /** Ends every member, then closes the job. */
  terminateJob: (job: unknown) => boolean
  /** Clears kill-on-close, then closes the job, so its members outlive it; false keeps it open. */
  releaseJob?: (job: unknown) => boolean
  /** Starts a child suspended in the job, outside the caller's jobs where they allow it, with
   *  stdio on the named pipes `<pipePrefix>-0..2`; `file` is looked up as libuv does. */
  spawnSuspendedInJob?: (
    job: unknown,
    file: string,
    commandLine: string,
    cwd: string,
    environment: string,
    searchPath: string,
    pipePrefix: string,
    onExit: (code: number) => void
  ) => WindowsSuspendedSpawn
  resumeSpawned?: (process: unknown) => boolean
  /** False once it has exited. */
  terminateSpawned?: (process: unknown) => boolean
}

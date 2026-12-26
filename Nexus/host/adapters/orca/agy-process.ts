import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { runProcess } from '../../../core/packages/process-host/src/run-process'
import { codexEnvironment } from './codex-stdio'
export function agySpec(home: string, key?: string) {
  const binary = process.platform === 'win32' ? 'agy.exe' : 'agy'
  const program =
    ['.nexus', '.local']
      .map((dir) => join(homedir(), dir, 'bin', binary))
      .find((p) => existsSync(p)) ?? binary
  const env = codexEnvironment(home)
  delete env.CODEX_HOME
  return {
    program,
    cwd: home,
    env: {
      ...env,
      SSH_CONNECTION: 'nexus',
      AGY_CLI_DISABLE_AUTO_UPDATE: 'true',
      ...(key ? { GEMINI_API_KEY: key } : {})
    }
  }
}
export async function agyCommand(home: string, args: string[]) {
  return runProcess({ ...agySpec(home), args, timeoutMs: 10000, maxOutputBytes: 512 * 1024 })
}

import { join, delimiter } from 'node:path'
import { homedir } from 'node:os'
import { codexEnvironment } from './codex-stdio'

export function claudeSpec(home: string) {
  const env = codexEnvironment(home)
  return {
    program: 'claude',
    cwd: home,
    env: {
      ...env,
      PATH: [env.PATH, join(homedir(), '.local', 'bin')].filter(Boolean).join(delimiter),
      CLAUDE_CONFIG_DIR: join(home, '.claude'),
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
      ENABLE_TOOL_SEARCH: 'false'
    }
  }
}

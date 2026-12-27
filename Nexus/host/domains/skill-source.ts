import { mkdtemp, rm, lstat, readFile, readdir, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, basename, isAbsolute } from 'node:path'
import { parse } from 'yaml'
import { runProcess } from '../../core/packages/process-host/src/run-process'
export async function readSkill(source: string) {
  let temp: string | undefined
  try {
    let path = source
    if (source.startsWith('https://')) {
      const url = new URL(source)
      if (url.username || url.password || url.search || url.hash) {
        throw new Error('无效的来源或格式')
      }
      temp = await mkdtemp(join(tmpdir(), 'nexus-skill-'))
      path = join(temp, 'source')
      const result = await runProcess({
        program: 'git',
        args: [
          '-c',
          'protocol.file.allow=never',
          'clone',
          '--depth=1',
          '--single-branch',
          '--',
          source,
          path
        ],
        cwd: temp,
        timeoutMs: 24000,
        maxOutputBytes: 4096,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
      })
      if (result.code !== 0) {
        throw new Error('无效的来源或格式')
      }
    }
    if (!isAbsolute(path)) {
      throw new Error('无效的来源或格式')
    }
    path = await realpath(path)
    const file = join(path, 'SKILL.md')
    const stat = await lstat(file)
    if (!stat.isFile() || stat.size > 65536) {
      throw new Error('无效的来源或格式')
    }
    const body = (await readFile(file, 'utf8')).trim()
    const header = body.match(/^---\r?\n([\s\S]+?)\r?\n---(?:\r?\n|$)/)
    const meta = header ? parse(header[1], { maxAliasCount: 0 }) : {}
    const name = String(meta?.name || basename(path)).trim()
    if (!/^[\p{L}\p{N}._-]{1,80}$/u.test(name) || !body) {
      throw new Error('无效的来源或格式')
    }
    return {
      name,
      description: String(meta?.description || '').slice(0, 500),
      body,
      files: (await readdir(path)).filter((n) => n !== '.git').slice(0, 100)
    }
  } catch {
    throw new Error(
      '请检查本地目录或 HTTPS Git 仓库。根目录需有有效的 SKILL.md，大小不超过 64 KB。'
    )
  } finally {
    if (temp) {
      await rm(temp, { recursive: true, force: true })
    }
  }
}

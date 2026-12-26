import { runProcess } from '../../core/packages/process-host/src/run-process'
import { createHash } from 'node:crypto'
import { redactString } from '../../core/shared/observability/redactor'
import { git, repository, readIndexBlob } from './file-git'
import { checkPath, decodeText } from './guarded-file'
import { readState, writeState } from './guarded-text'
import { inspectFiles } from './files'
import type { WorkAction, WorkResult } from '../../protocol/workbench'

async function change(root: string, args: string[]) {
  const result = await runProcess({
    program: 'git',
    args: ['--no-pager', '--literal-pathspecs', ...args],
    cwd: root,
    timeoutMs: 45000,
    maxOutputBytes: 65536,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      USERPROFILE: process.env.USERPROFILE,
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMPDIR: process.env.TMPDIR,
      GIT_TERMINAL_PROMPT: '0',
      GIT_EDITOR: 'false'
    }
  })
  if (result.timedOut) {
    throw new Error('Git 操作超时，请刷新核对结果')
  }
  if (result.code !== 0) {
    throw new Error(redactString((result.stderr || result.stdout || 'Git 操作失败').slice(-500)))
  }
}
async function summary(root: string) {
  const branch = (await git(root, ['symbolic-ref', '-q', '--short', 'HEAD'], true))
    .toString()
    .trim()
  const head = await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], true)
  const refs = (
    await git(root, ['for-each-ref', '--count=500', '--format=%(refname:strip=2)', 'refs/heads/'])
  )
    .toString()
    .split('\n')
    .filter(Boolean)
  const staged = (
    await git(root, ['diff', '--cached', '--no-ext-diff', '--no-renames', '--name-only', '-z'])
  )
    .toString()
    .split('\0')
    .filter(Boolean)
  const stamp = createHash('sha256')
    .update(branch)
    .update(head)
    .update(await git(root, ['ls-files', '--stage', '-z'], false, 16 * 1024 * 1024))
    .update(
      await git(root, [
        'for-each-ref',
        '--count=500',
        '--format=%(refname) %(objectname)',
        'refs/heads/'
      ])
    )
    .digest('hex')
  return { branch, branches: refs, stamp, staged }
}
export async function workGit(root: string, a: WorkAction): Promise<WorkResult> {
  if (!(await repository(root))) {
    throw new Error('当前目录不是 Git 工作树')
  }
  const stale = '文件或 Git 状态已变化，请刷新后重试'
  if (a.kind === 'stage' || a.kind === 'unstage' || a.kind === 'discard') {
    checkPath(a.path)
    const scope = a.kind === 'unstage' ? 'index' : 'working'
    const diff = await inspectFiles(root, { kind: 'diff', scope, path: a.path })
    if (diff.kind !== 'diff' || diff.digest !== a.stamp || diff.redacted) {
      throw new Error(stale)
    }
    const list = await inspectFiles(root, { kind: 'changes' })
    if (
      list.kind !== 'changes' ||
      !list.entries.some(
        (e) =>
          e.path === a.path &&
          e.status !== 'conflict' &&
          (scope === 'index' ? e.staged : e.unstaged)
      )
    ) {
      throw new Error(stale)
    }
    if (a.kind === 'discard') {
      const current = await readState(root, a.path)
      const entry = (await git(root, ['ls-files', '-s', '-z', '--', a.path])).toString()
      if (!entry) {
        throw new Error('未跟踪文件请在文件页核对后删除')
      }
      const content = decodeText(await readIndexBlob(root, a.path))
      if (content.redacted) {
        throw new Error('不能还原受保护文件')
      }
      const latest = await inspectFiles(root, { kind: 'diff', scope, path: a.path })
      if (latest.kind !== 'diff' || latest.digest !== a.stamp) {
        throw new Error(stale)
      }
      await writeState(root, a.path, current, {
        text: content.content,
        mode: current?.mode ?? (entry.startsWith('100755') ? 0o700 : 0o600)
      })
    } else {
      await change(root, [a.kind === 'stage' ? 'add' : 'reset', '--', a.path])
    }
    return {
      message:
        a.kind === 'stage' ? '已暂存' : a.kind === 'unstage' ? '已取消暂存' : '已还原至暂存区版本'
    }
  }
  const state = await summary(root)
  if (a.kind === 'status') {
    return state
  }
  if (!('stamp' in a) || state.stamp !== a.stamp) {
    throw new Error(stale)
  }
  if (a.kind === 'commit') {
    if (!state.staged.length) {
      throw new Error('没有已暂存文件')
    }
    for (const path of state.staged) {
      checkPath(path)
    }
    await change(root, ['commit', '-m', a.message])
    return { message: '已提交到本地' }
  }
  if (!('name' in a) || a.name.startsWith('-') || a.name.includes('@{') || a.name === 'HEAD') {
    throw new Error('分支名无效')
  }
  await git(root, ['check-ref-format', '--branch', a.name])
  if (a.kind !== 'branch' && !state.branches.includes(a.name)) {
    throw new Error('请选择已有本地分支')
  }
  if (a.kind === 'removeBranch') {
    await change(root, ['branch', '-d', '--', a.name])
  } else {
    if ((await git(root, ['status', '--porcelain', '-z', '--untracked-files=normal'])).length) {
      throw new Error('工作树存在变更，请先处理后切换')
    }
    await change(
      root,
      a.kind === 'branch'
        ? ['switch', '-c', a.name]
        : ['switch', '--no-overwrite-ignore', '--no-guess', '--', a.name]
    )
  }
  return { message: '分支操作完成' }
}

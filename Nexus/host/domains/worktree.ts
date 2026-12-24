import { lstat, mkdir, realpath, rmdir } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { isSafeGitRefName } from '../../../src/shared/git/status/git-status-upstream-ref'
import {
  worktreeInput,
  worktreePlan,
  type WorktreeInput,
  type WorktreePlan
} from '../../protocol/worktree'
import { git, repository, GitPreviewError } from './file-git'

function validName(name: string) {
  return (
    name.isWellFormed() &&
    name.trim() === name &&
    !name.startsWith('.') &&
    !name.endsWith('.') &&
    !/[\\/:"<>|?*\p{Cc}\p{Cf}]/u.test(name) &&
    !/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(name) &&
    Buffer.byteLength(name) <= 255
  )
}

async function identity(path: string) {
  const info = await lstat(path, { bigint: true })
  if (!info.isDirectory() || (await realpath(path)) !== path) {
    throw new Error('工作目录已变化，请重新打开项目')
  }
  return [info.dev, info.ino, info.birthtimeNs].join('.')
}

async function sharedRepository(root: string) {
  const gitDir = (await git(root, ['rev-parse', '--git-common-dir'])).toString().trimEnd()
  return identity(await realpath(resolve(root, gitDir)))
}

async function verifyRepository(root: string) {
  if (!(await repository(root))) {
    throw new Error('项目主目录没有 Git 仓库，可改用空目录或关联已有目录')
  }
  // Checkout reads configuration again in the new worktree, including conditional imports.
  const unsafe = await git(
    root,
    [
      'config',
      '--name-only',
      '--get-regexp',
      '^(filter\\..*\\.(smudge|clean|process)|include(if\\..*)?\\.path|core\\.worktree)$'
    ],
    true
  )
  if (unsafe.length) {
    throw new Error('仓库配置了外部过滤器、配置引用或自定义工作区，请在 Git 中创建后关联目录')
  }
}

async function gitPlan(root: string, branch?: string) {
  if (
    !branch ||
    branch.startsWith('-') ||
    branch.toUpperCase() === 'HEAD' ||
    branch === '@' ||
    !isSafeGitRefName(`refs/heads/${branch}`) ||
    !branch.split('/').every(validName)
  ) {
    throw new Error('请输入有效的新分支名，例如 feature/search')
  }
  await verifyRepository(root)
  const head = (await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], true))
    .toString()
    .trim()
  if (!head) {
    throw new Error('主目录还没有提交，请先在 Git 中提交一次')
  }
  const parts = branch.split('/')
  const names = parts.map((_, i) => parts.slice(0, i + 1).join('/'))
  const match = await git(root, [
    'branch',
    '--list',
    '--format=%(refname)',
    ...names,
    `${branch}/*`
  ])
  if (match.length) {
    throw new Error('分支已存在或与现有分支冲突，请换一个分支名')
  }
  return { head, branch }
}

async function plan(root: string, request: WorktreeInput) {
  const input = worktreeInput.parse(request)
  if (!validName(input.name)) {
    throw new Error('名称应为单层目录名，不能使用隐藏名称、保留名称或路径分隔符')
  }
  if (input.kind === 'folder' && input.branch !== undefined) {
    throw new Error('普通目录不能指定分支')
  }
  const parent = dirname(root)
  if (
    !isAbsolute(root) ||
    parent === root ||
    root.split(/[\\/]/).some((part) => part.toLowerCase() === '.git')
  ) {
    throw new Error('请选择可在同级创建目录的项目')
  }
  const path = join(parent, input.name)
  const id = [await identity(root)]
  const existing = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') {
      return null
    }
    throw error
  })
  if (existing) {
    throw new Error('目标路径已存在，请换一个名称或关联已有目录')
  }
  const gitInfo = input.kind === 'git' ? await gitPlan(root, input.branch) : undefined
  if (gitInfo) {
    id.push(await sharedRepository(root))
  }
  id.push(await identity(parent))
  return worktreePlan.parse({
    projectId: input.projectId,
    kind: input.kind,
    path,
    root,
    identity: id.join('/'),
    ...gitInfo
  })
}

export async function planWorktree(root: string, input: WorktreeInput): Promise<WorktreePlan> {
  try {
    return await plan(root, input)
  } catch (error) {
    if (error instanceof GitPreviewError) {
      throw new Error('无法安全读取 Git 仓库，请检查 Git 安装、工作树配置与外部过滤器')
    }
    if (error instanceof Error && 'code' in error) {
      throw new Error('无法访问工作目录，请核对路径与权限')
    }
    throw error
  }
}

async function checkout(plan: WorktreePlan, branch: string, head: string, reserved: string) {
  const { root, path } = plan
  try {
    await git(
      root,
      ['worktree', 'add', '--quiet', '-b', branch, '--', path, head],
      false,
      1024 * 1024,
      60000
    )
    const actual = (await git(path, ['rev-parse', '--verify', 'HEAD'])).toString().trim()
    const ref = (await git(path, ['symbolic-ref', 'HEAD'])).toString().trim()
    if (
      actual !== head ||
      ref !== `refs/heads/${branch}` ||
      !(await repository(path)) ||
      (await sharedRepository(path)) !== (await sharedRepository(root))
    ) {
      throw new Error('新工作树的提交或分支与预览不符')
    }
  } catch {
    try {
      if ((await identity(path)) === reserved) {
        await rmdir(path)
      }
    } catch {
      // Keep partial checkouts and any concurrent edits for inspection.
    }
    throw new Error('Git 未能完成创建或核验，请先检查分支与目标目录，已生成的文件会保留')
  }
}

export async function createWorktree(
  root: string,
  input: WorktreeInput,
  expected: WorktreePlan
): Promise<string> {
  const current = await planWorktree(root, input)
  if (!isDeepStrictEqual(current, worktreePlan.parse(expected))) {
    throw new Error('目录、分支或起始提交已变化，请重新预览')
  }
  const { path, branch, head } = current
  try {
    await mkdir(path, { mode: 0o700 })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
      throw new Error('目标路径已被占用，请重新预览')
    }
    throw new Error('创建目录失败，请确认项目同级目录允许写入')
  }
  const reserved = await identity(path)
  if (branch && head) {
    await checkout(current, branch, head, reserved)
  }
  if ((await identity(path)) !== reserved) {
    throw new Error('目标目录已被替换，请先核对磁盘内容')
  }
  return path
}

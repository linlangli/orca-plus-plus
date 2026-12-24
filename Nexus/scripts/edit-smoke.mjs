import assert from 'node:assert/strict'
import { existsSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function verifyEdits({ local, peer, workspace, workspaceId, until, restart }) {
  const path = join(workspace, 'example.md')
  const contents = () => readFileSync(path, 'utf8')
  writeFileSync(path, 'Original\nUser draft\n')
  const a = await local('new', workspaceId)
  const b = await local('new', workspaceId)
  async function propose(session, text) {
    const run = await local('send', session, `review-edit-${text}`)
    const state = await until(session, (s) => s.status === 'approval' || s.status === 'idle')
    const pending = state.sessions.find((s) => s.id === session)
    assert.equal(pending.editApproval, true)
    return [run, pending.approvalId]
  }
  const [one, two] = await Promise.all([propose(a, 'First'), propose(b, 'Second')])
  await assert.rejects(peer('review', one[0]), /本地/)
  await assert.rejects(local('decide', one[1], 'allow'))
  const selection = await local('review', ...one)
  const other = await local('review', ...two)
  assert.equal(selection.action, 'apply')
  assert.equal(contents(), 'Original\nUser draft\n')
  const confirm = ({ stamp }, [run, approval]) =>
    local('confirm', run, stamp, ...(approval ? [approval] : []))
  const remote = await peer('review', ...one)
  assert.equal(remote.files[0].patch, selection.files[0].patch)
  await assert.rejects(peer('confirm', one[0], selection.stamp, one[1]), /刷新预览/)
  const attempts = await Promise.allSettled([
    confirm(selection, one),
    peer('confirm', one[0], remote.stamp, one[1])
  ])
  assert.equal(attempts.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(contents(), 'First\nUser draft\n')
  await assert.rejects(confirm(other, two), /刷新预览/)
  const collision = await local('review', ...two)
  assert(collision.files[0].conflict)
  assert.equal(collision.files[0].lastWriter, 'review-edit-First')
  await assert.rejects(confirm(collision, two), /冲突/)
  await local('decide', two[1], 'deny')
  await Promise.all([a, b].map((id) => until(id, (s) => s.status === 'idle')))
  await restart()
  const id = one[0]
  const undo = await local('review', id)
  await assert.rejects(peer('confirm', id, undo.stamp), /本地/)
  assert.equal(undo.action, 'undo')
  writeFileSync(path, 'First\nNew personal edit\n')
  await assert.rejects(confirm(undo, [id]), /刷新预览/)
  await confirm(await local('review', id), [id])
  assert.equal(contents(), 'Original\nNew personal edit\n')
  const redo = await local('review', id)
  assert.equal(redo.action, 'redo')
  await confirm(redo, [id])
  assert.equal(contents(), 'First\nNew personal edit\n')
  await assert.rejects(confirm(redo, [id]))
  writeFileSync(path, 'My own rewrite\nNew personal edit\n')
  const overlap = await local('review', id)
  assert(overlap.files[0].conflict)
  await assert.rejects(confirm(overlap, [id]), /冲突/)
  if (process.platform !== 'win32') {
    symlinkSync(path, join(workspace, 'link.md'))
    await local('send', a, 'review-edit-link')
    const state = await until(a, (s) => s.status === 'idle' || s.status === 'approval')
    assert.equal(state.sessions.find((s) => s.id === a).status, 'idle')
  }
  assert.equal(contents(), 'My own rewrite\nNew personal edit\n')
  console.log(
    'PASS  reviewed Codex tools, stale approval and conflict protection, durable undo/redo, preservation of unrelated edits'
  )
}

export async function verifyFileLifecycle({ local, peer, session, path, until }) {
  const settled = (s) => s.status === 'idle'
  async function pending(prompt) {
    const run = await peer('send', session, prompt)
    const snap = await until(session, (s) => s.status === 'approval' || settled(s))
    const task = snap.sessions.find((s) => s.id === session)
    assert(task.editApproval)
    const approval = task.approvalId
    const review = await peer('review', run, approval)
    return { run, approval, workspace: task.workspaceId, review }
  }
  const create = await pending('add-empty')
  assert.equal(create.review.files[0].operation, 'create')
  await assert.rejects(local('archive', create.workspace), /任务/)
  assert(!existsSync(path))
  const accepted = await peer('confirm', create.run, create.review.stamp, create.approval)
  assert.deepEqual(accepted.completed, ['note.md'])
  await until(session, settled)
  assert.equal(readFileSync(path, 'utf8'), '')
  const del = await pending('delete-note')
  assert.equal(del.review.files[0].operation, 'delete')
  writeFileSync(path, 'My own change')
  await assert.rejects(peer('confirm', del.run, del.review.stamp, del.approval))
  const changed = await peer('review', del.run, del.approval)
  assert(changed.files[0].conflict)
  await assert.rejects(peer('confirm', del.run, changed.stamp, del.approval))
  await local('decide', del.approval, 'deny')
  await until(session, settled)
  assert.equal(readFileSync(path, 'utf8'), 'My own change')
  const deletion = await pending('delete-note')
  await peer('confirm', deletion.run, deletion.review.stamp, deletion.approval)
  await until(session, settled)
  assert(!existsSync(path))
  async function replay(action, operation) {
    const plan = await local('review', deletion.run)
    assert.equal(plan.action, action)
    assert.equal(plan.files[0].operation, operation)
    assert.deepEqual((await local('confirm', deletion.run, plan.stamp)).completed, ['note.md'])
  }
  await replay('undo', 'create')
  assert.equal(readFileSync(path, 'utf8'), 'My own change')
  await replay('redo', 'delete')
  assert(!existsSync(path))
  writeFileSync(path, 'New owner')
  const conflict = await local('review', deletion.run)
  assert(conflict.files[0].conflict)
  await assert.rejects(local('confirm', deletion.run, conflict.stamp))
  await assert.rejects(peer('archive', create.workspace), /本地/)
  await local('archive', create.workspace)
  await assert.rejects(peer('send', session, 'stale tab'))
  await assert.rejects(local('review', deletion.run))
  assert.equal(readFileSync(path, 'utf8'), 'New owner')
  assert.equal(await local('restore', create.workspace), session)
  assert((await local('snapshot')).sessions.find((s) => s.id === session).hasThread)
  console.log(
    'PASS  remote review, create empty file, deletion conflicts and reversible workspace archive'
  )
}

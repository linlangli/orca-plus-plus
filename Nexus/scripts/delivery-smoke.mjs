import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function verifyDelivery({
  local,
  peer,
  workspace,
  workspaceId,
  hostId,
  inputs,
  until,
  fullHistory,
  restart,
  revoke
}) {
  const session = await local('new', workspaceId)
  const current = (state) => state.sessions.find((s) => s.id === session)
  const wait = async (condition) => current(await until(session, condition))
  const deliver = (action, client = local) => client('deliver', session, JSON.stringify(action))
  const runId = await local('send', session, 'ask-before-exec')
  const { approvalId } = await wait((s) => s.status === 'approval')
  const first = {
    kind: 'enqueue',
    runId,
    id: randomUUID(),
    prompt: 'queue-first',
    citations: [],
    version: 0
  }
  const second = { ...first, id: randomUUID(), prompt: 'queue-second', version: 1 }
  assert.equal(await deliver(first, peer), 1)
  assert.equal(await deliver(second), 2)
  assert.equal(await deliver({ kind: 'pause', version: 2 }), 3)
  const move = { kind: 'move', id: second.id, to: 0, version: 3 }
  assert.equal(await deliver(move), 4)
  await assert.rejects(deliver({ kind: 'clear', version: 3 }, peer))
  const ordered = current(await local('snapshot')).queue
  assert(ordered.paused)
  assert.deepEqual(
    ordered.items.map((item) => item.id),
    [second.id, first.id]
  )
  const edit = {
    kind: 'update',
    id: second.id,
    prompt: 'edited',
    version: 4,
    resume: true,
    detach: false
  }
  const saves = await Promise.allSettled([
    deliver(edit),
    deliver({ ...edit, prompt: 'remote-edited' }, peer)
  ])
  assert.equal(saves.filter((result) => result.status === 'fulfilled').length, 1)
  const winner = saves[0].status === 'fulfilled' ? 'edited' : 'remote-edited'
  await local('decide', approvalId, 'deny')
  const idle = await wait((s) => s.status === 'idle' && s.runId === first.id)
  assert.deepEqual(idle.queue.items, [])
  const userMessages = () =>
    inputs.map((raw) => JSON.parse(raw).findLast((m) => m.role === 'user')?.content?.[0]?.text)
  assert.deepEqual(
    userMessages().filter((text) =>
      ['queue-first', 'queue-second', 'edited', 'remote-edited'].includes(text)
    ),
    [winner, 'queue-first']
  )
  console.log('PASS  transactional reordering, stale clear and concurrent queue edits')

  const path = 'cite.md'
  const original = 'included-line\nexcluded-line\n'
  writeFileSync(join(workspace, path), original)
  const { digest } = await local('files', workspaceId, JSON.stringify({ kind: 'read', path }))
  const citations = [
    { hostId, workspaceId, path, kind: 'read', digest, range: { start: 1, end: 1 } }
  ]
  await assert.rejects(peer('send', session, 'remote', randomUUID(), JSON.stringify(citations)))
  const live = await local('send', session, 'interrupt-this-turn')
  await wait(() => userMessages().at(-1) === 'interrupt-this-turn')
  const steer = { kind: 'steer', runId: live, prompt: 'extra', citations: [], id: randomUUID() }
  await deliver(steer)
  await deliver(steer)
  const steering = (await fullHistory()).filter((e) => e.runId === live && e.type === 'steer')
  assert.deepEqual(
    steering.map((e) => e.text),
    ['extra']
  )
  const queued = {
    ...first,
    runId: live,
    version: idle.queue.version,
    citations,
    id: randomUUID(),
    prompt: 'read-selection'
  }
  await deliver(queued)
  await assert.rejects(deliver({ ...steer, id: queued.id }))
  await local('stop', live)
  const stopped = await wait((s) => s.status === 'stopped')
  assert(stopped.queue.paused)
  writeFileSync(join(workspace, path), 'replaced')
  await restart()
  const recovered = current(await local('snapshot'))
  assert(recovered.queue.paused)
  assert.equal(recovered.queue.items[0].id, queued.id)
  const before = inputs.length
  const resume = { kind: 'resume', version: recovered.queue.version }
  await assert.rejects(deliver(resume, peer))
  await deliver(resume)
  const stale = await wait((s) => s.queue.paused?.includes('已改变'))
  assert.equal(inputs.length, before)
  writeFileSync(join(workspace, path), original)
  await deliver({ ...resume, version: stale.queue.version })
  const sent = await wait((s) => s.status === 'idle' && s.runId === queued.id)
  assert.match(userMessages().at(-1), /included-line/)
  assert.doesNotMatch(userMessages().at(-1), /excluded-line/)
  console.log('PASS  steer deduplication, restart, stale reference and selected lines')

  const pending = await local('send', session, 'ask-before-exec')
  const approval = await wait((s) => s.status === 'approval')
  await deliver({ ...first, id: randomUUID(), runId: pending, version: sent.queue.version }, peer)
  await revoke()
  await local('decide', approval.approvalId, 'deny')
  const revoked = await wait((s) => s.status === 'idle')
  assert.equal(revoked.queue.paused, 'revoked')
  assert.equal(revoked.queue.items.length, 1)
  await deliver({ kind: 'clear', version: revoked.queue.version })
  const cleared = current(await local('snapshot')).queue
  assert.deepEqual(cleared.items, [])
  assert.equal(cleared.paused, null)
}

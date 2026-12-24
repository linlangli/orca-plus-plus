import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'
import { delivery } from '../protocol/delivery'
import { citations } from '../protocol/citations'
import { commands, entity, type Command } from '../protocol'
import { fileQuery } from '../protocol/files'
import { mergeInput } from '../protocol/merge'
import { worktreeInput, worktreePlan } from '../protocol/worktree'
import { pairRemote, remoteIdentity } from '../remote/client'
import { local } from './local'
import { peerFile, connectPeer } from './peers'

const [action, ...args] = process.argv.slice(2)
const peer = process.env.NEXUS_PEER
function parse(): Command {
  switch (action) {
    case 'open':
      if (args[0]) {
        return { method: 'open', path: resolve(args[0]), projectId: args[1] }
      }
      break
    case 'snapshot':
      return { method: 'snapshot', after: Number(args[0] || 0) }
    case 'attention':
      return { method: action }
    case 'deliver':
      return { method: action, sessionId: args[0], action: delivery.parse(JSON.parse(args[1])) }
    case 'new':
      return { method: 'new', workspaceId: args[0], operationId: args[1] ?? randomUUID() }
    case 'chat':
      return { method: 'chat', operationId: args[0] ?? randomUUID() }
    case 'merge':
      return {
        method: 'merge',
        input: mergeInput.parse(JSON.parse(args[0])),
        operationId: args[1] ?? randomUUID()
      }
    case 'rename':
      return { method: 'rename', entity: entity.parse(args[0]), id: args[1], title: args[2] }
    case 'files':
      return { method: 'files', workspaceId: args[0], query: fileQuery.parse(JSON.parse(args[1])) }
    case 'planWorktree':
      return { method: action, input: worktreeInput.parse(JSON.parse(args[0])) }
    case 'archive':
    case 'restore':
      return { method: 'archive', workspaceId: args[0], archived: action === 'archive' }
    case 'createWorktree':
      return {
        method: action,
        input: worktreeInput.parse(JSON.parse(args[0])),
        expected: worktreePlan.parse(JSON.parse(args[1]))
      }
    case 'review':
      return { method: action, target: { runId: args[0], approvalId: args[1] } }
    case 'confirm':
      return { method: action, target: { runId: args[0], approvalId: args[2] }, stamp: args[1] }
    case 'account':
      return { method: action, action: 'status' }
    case 'send':
      return {
        method: 'send',
        sessionId: args[0],
        prompt: args[1],
        citations: args[3] ? citations.parse(JSON.parse(args[3])) : undefined,
        operationId: args[2] ?? randomUUID()
      }
    case 'decide':
      if (['allow', 'deny'].includes(args[1])) {
        return { method: 'decide', approvalId: args[0], allow: args[1] === 'allow' }
      }
      break
    case 'stop':
      return { method: 'stop', runId: args[0] }
    case 'approve':
    case 'revoke':
      return { method: action, deviceId: args[0] }
    case 'shutdown':
    case 'offer':
    case 'devices':
      return { method: action }
  }
  throw new Error(
    '用法见 Nexus/README.md。支持 account / open / planWorktree / createWorktree / archive / restore / chat / snapshot / attention / new / rename / merge / files / review / confirm / send / deliver / stop / decide / offer / pair / devices / approve / revoke / shutdown'
  )
}

async function main() {
  if (action === 'pair') {
    if (!args[0] || peer) {
      throw new Error('本机使用 pair <设备别名>，从标准输入读取邀请')
    }
    const file = peerFile(args[0])
    if (existsSync(file)) {
      throw new Error('设备别名已存在')
    }
    const connection = await pairRemote(readFileSync(0, 'utf8').trim())
    writeFileSync(file, connection, { mode: 0o600, flag: 'wx' })
    return remoteIdentity(connection)
  }
  const command = commands.parse(parse())
  if (!peer) {
    return local(command)
  }
  return (await connectPeer(peer)).call(command)
}
main()
  .then((value) =>
    process.stdout.write(`${action === 'offer' ? String(value) : JSON.stringify(value)}\n`)
  )
  .catch((error) => {
    process.stderr.write(
      `${error instanceof z.ZodError ? '请检查参数和协议版本' : error instanceof Error ? error.message : '操作失败'}\n`
    )
    process.exitCode = 1
  })

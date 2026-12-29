import { readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import { response, version, type Command } from '../protocol'

export const home = resolve(process.env.NEXUS_HOME || join(homedir(), '.nexus'))
export const root = join(home, 'host-v1')
export const metadata = join(root, 'connection.json')
const endpoint = z.strictObject({
  hostId: z.uuid(),
  token: z.string().min(40),
  socket: z.string().min(1),
  version: z.literal(version)
})
export function localEndpoint() {
  return endpoint.parse(JSON.parse(readFileSync(metadata, 'utf8')))
}

export function resultOf(value: unknown) {
  const reply = response.parse(value)
  if (!reply.ok) {
    throw new Error(reply.error)
  }
  return reply.result
}

export async function local(command: Command, target = localEndpoint()): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = connect(target.socket)
    let buffer = ''
    socket.setEncoding('utf8')
    socket.setTimeout(
      command.method === 'createWorktree'
        ? 90000
        : command.method === 'integrations' && command.action.kind === 'importOrca'
          ? 300000
          : command.method === 'resetRadar' ||
              command.method === 'integrations' ||
              command.method === 'probeProvider' ||
              command.method === 'account' ||
              command.method === 'network'
            ? 35000
            : 10000,
      () => socket.destroy(new Error('主机响应超时，请核对操作结果'))
    )
    socket.once('connect', () => {
      const { token, hostId } = target
      socket.write(`${JSON.stringify({ token, hostId, command, version })}\n`)
    })
    socket.on('data', (chunk) => {
      buffer += chunk
      if (buffer.length > 8 * 1024 * 1024) {
        socket.destroy(new Error('主机响应过大'))
        return
      }
      if (!buffer.includes('\n')) {
        return
      }
      socket.destroy()
      try {
        resolve(resultOf(JSON.parse(buffer)))
      } catch (error) {
        reject(error)
      }
    })
    socket.once('error', reject)
    socket.once('close', () => reject(new Error('连接已关闭，请核对操作结果')))
  })
}

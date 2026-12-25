import { connectHost } from './connect-host'
import { PeerManager } from './peer-manager'
import { connectPeer } from '../../client/peers'
import type { Command } from '../../protocol'

export function hostConnections() {
  type Connection = Awaited<ReturnType<typeof connectHost>>
  const offline = new Set<string>()
  const connections = new Map<string, Promise<Connection>>()
  const manager = new PeerManager((name) => connections.delete(name))
  function connection(name: unknown) {
    if (typeof name !== 'string') {
      throw new Error('请先选择设备')
    }
    if (manager.paused.has(name)) {
      throw new Error('设备已断开，请重新连接')
    }
    let promise = connections.get(name)
    if (!promise) {
      promise = (name ? connectPeer(name) : connectHost()).catch((error) => {
        connections.delete(name)
        throw error
      })
      connections.set(name, promise)
    }
    return promise
  }
  async function request(name: unknown, command: Command) {
    const remote = typeof name === 'string' && name
    const snapshot = command.method === 'snapshot'
    if (remote && offline.has(remote) && !snapshot && command.method !== 'attention') {
      throw new Error('主机离线，恢复连接后再操作')
    }
    try {
      const client = await connection(name)
      const result = await client.call(command)
      if (remote && snapshot) {
        offline.delete(remote)
      }
      return result
    } catch (error) {
      if (remote && snapshot) {
        offline.add(remote)
      }
      if (
        (command.method === 'snapshot' || command.method === 'attention') &&
        typeof name === 'string'
      ) {
        connections.delete(name)
      }
      throw error
    }
  }
  return { manager, connection, request }
}

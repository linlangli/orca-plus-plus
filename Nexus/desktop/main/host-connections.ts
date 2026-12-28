import { shell } from 'electron'
import { writeClipboardTextAndVerify } from '../../core/main/window/clipboard/clipboard-text-write-verify'
import { setTimeout as delay } from 'node:timers/promises'
import {
  accessState,
  networkControl,
  networkVersion,
  type AccessState
} from '../../protocol/tailnet'
import { attentionSchema } from '../../protocol/attention'
import { local, localEndpoint } from '../../client/local'
import { connectHost } from './connect-host'
import { PeerManager } from './peer-manager'
import { connectPeer } from '../../client/peers'
import type { Command } from '../../protocol'

async function networkStatus(response: Promise<unknown>): Promise<AccessState> {
  try {
    const state = accessState.parse(await response)
    if ((state.networkVersion ?? 1) < networkVersion && !state.managed) {
      return { ...state, outdated: true, error: undefined }
    }
    return state
  } catch (reason) {
    if (reason instanceof Error && reason.message.includes('协议版本')) {
      return { outdated: true, managed: false, enabled: false, devices: [] }
    }
    throw reason
  }
}

export function hostConnections() {
  type Connection = Awaited<ReturnType<typeof connectHost>> & { close?: () => void }
  const offline = new Set<string>()
  const connections = new Map<string, Promise<Connection>>()
  function invalidate(name: string) {
    const previous = connections.get(name)
    connections.delete(name)
    void previous?.then(
      (client) => client.close?.(),
      () => undefined
    )
  }
  const manager = new PeerManager(invalidate)
  function connection(name: unknown) {
    if (typeof name !== 'string') {
      throw new Error('请先选择设备')
    }
    if (manager.paused.has(name)) {
      throw new Error('设备已断开，请重新连接')
    }
    let promise = connections.get(name)
    if (!promise) {
      promise = (name ? connectPeer(name, true) : connectHost()).catch((error) => {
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
        invalidate(name)
      }
      throw error
    }
  }
  async function copyPairingLink() {
    const { enabled, invitation } = await network({ kind: 'status' })
    if (!enabled || !invitation || invitation.expires <= Date.now()) {
      throw new Error('配对链接已失效')
    }
    await writeClipboardTextAndVerify(invitation.url)
    return invitation.url
  }
  let setupOpened = false
  async function setupServe() {
    const { enabled, serveSetup } = await network({ kind: 'status' })
    if (
      !setupOpened &&
      enabled &&
      serveSetup &&
      /^https:\/\/login\.tailscale\.com\/f\/serve\?node=[a-zA-Z0-9_-]+$/.test(serveSetup)
    ) {
      setupOpened = true
      try {
        await shell.openExternal(serveSetup, { activate: false })
      } catch {
        setupOpened = false
        throw new Error('无法打开 Tailscale 授权页')
      }
    }
  }
  async function network(input: unknown) {
    const state = accessState.parse(await runNetwork(input))
    if (!state.enabled || (state.address && !state.phoneError)) {
      setupOpened = false
    }
    return state
  }
  async function runNetwork(input: unknown) {
    const action = networkControl.parse(input)
    if (action.kind === 'status') {
      return networkStatus(request('', { method: 'network', action }))
    }
    if (action.kind !== 'upgrade') {
      return request('', { method: 'network', action })
    }
    const target = localEndpoint()
    const state = await networkStatus(
      local({ method: 'network', action: { kind: 'status' } }, target)
    )
    if (!state.outdated) {
      throw new Error('后台服务已更新，请刷新')
    }
    const unmanaged =
      state.enabled ||
      (await local({ method: 'devices' }, target).then(
        () => false,
        (e: Error) => e.message === '未启用远程连接'
      ))
    if (!unmanaged) {
      throw new Error('请先关闭命令行启动的监听服务')
    }
    await local({ method: 'shutdown' }, target)
    invalidate('')
    await delay(300)
    return request('', { method: 'network', action: { kind: 'toggle', enabled: true } })
  }
  async function attention(name: unknown) {
    const target = name === '' ? localEndpoint() : await connection(name)
    const result = attentionSchema.parse(
      await ('socket' in target
        ? local({ method: 'attention' }, target)
        : request(name, { method: 'attention' }))
    )
    if (result.hostId !== target.hostId) {
      throw new Error('主机标识不匹配')
    }
    return result
  }
  return { manager, connection, request, attention, network, copyPairingLink, setupServe }
}

export function localOnly(name: unknown) {
  if (name !== '') {
    throw new Error('此操作仅允许在执行主机本地完成')
  }
  return name
}

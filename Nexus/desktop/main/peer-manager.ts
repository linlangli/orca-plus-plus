import { invite, pairingStatus } from './computers'
import { linkSync, lstatSync, unlinkSync, writeFileSync } from 'node:fs'
import { connectCredential, connectPeer, peerFile, peers } from '../../client/peers'
import { pairRemote, remoteIdentity } from '../../remote/client'
import { peerAction, type Pairing } from '../../protocol/peers'

function available(name: string) {
  if (peers().some((alias) => alias.normalize().toLowerCase() === name.normalize().toLowerCase())) {
    throw new Error('设备名称已存在，请换一个名称')
  }
  return peerFile(name)
}

export class PeerManager {
  readonly paused = new Set<string>()
  private pending?: { automatic: boolean; name: string; credential: string; identity: Pairing }

  constructor(private invalidate: (name: string) => void) {}

  list() {
    return peers().map((name) => ({ name, paused: this.paused.has(name) }))
  }

  async run(input: unknown): Promise<Pairing | null> {
    const result = peerAction.safeParse(input)
    if (!result.success) {
      throw new Error(
        '请检查邀请和设备名称，名称限 48 个字，可包含中英文、数字、空格、短横线和下划线'
      )
    }
    const action = result.data.kind === 'connect' ? await invite(result.data.address) : result.data
    if (action.kind === 'pair') {
      available(action.name)
      const expires = Date.now() + 120000
      const credential = await pairRemote(action.offer)
      const identity = { ...remoteIdentity(credential), expires, name: action.name }
      this.pending = {
        automatic: result.data.kind === 'connect',
        name: action.name,
        credential,
        identity
      }
      return identity
    }
    if ('id' in action) {
      const pending = this.pending
      if (!pending || pending.identity.deviceId !== action.id) {
        throw new Error('配对请求已失效，请获取新邀请')
      }
      if (action.kind === 'cancel') {
        if (pending.automatic) {
          void pairingStatus(pending.credential, 'cancel')
        }
        this.pending = undefined
        return null
      }
      if (Date.now() >= pending.identity.expires) {
        this.pending = undefined
        throw new Error('等待超时，请获取新邀请')
      }
      if (pending.automatic) {
        const status = await pairingStatus(pending.credential, 'status')
        if (status === 'pending') {
          return pending.identity
        }
        if (status === 'denied') {
          this.pending = undefined
          throw new Error('对方已拒绝配对，请确认后重试')
        }
      }
      try {
        await connectCredential(pending.credential)
      } catch {
        return pending.identity
      }
      if (this.pending !== pending) {
        throw new Error('配对已取消')
      }
      writeFileSync(available(pending.name), pending.credential, { mode: 0o600, flag: 'wx' })
      this.pending = undefined
      return null
    }
    const { name } = action
    const file = peerFile(name)
    if (!peers().includes(name) || !lstatSync(file).isFile()) {
      throw new Error('未找到设备，请刷新列表')
    }
    switch (action.kind) {
      case 'rename': {
        if (action.next === name) {
          return null
        }
        const next = available(action.next)
        linkSync(file, next)
        try {
          unlinkSync(file)
        } catch (error) {
          unlinkSync(next)
          throw error
        }
        if (this.paused.delete(name)) {
          this.paused.add(action.next)
        }
        break
      }
      case 'delete':
        unlinkSync(file)
        this.paused.delete(name)
        break
      case 'disconnect':
        this.paused.add(name)
        break
      case 'reconnect':
        await connectPeer(name)
        this.paused.delete(name)
        break
    }
    this.invalidate(name)
    return null
  }
}

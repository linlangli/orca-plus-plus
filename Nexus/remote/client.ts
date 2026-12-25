import { WebSocket } from 'ws'
import { mintDeviceCredential } from '../../src/main/runtime/rpc/server/pairing/device-credential'
import { hashPairingToken } from '../../src/main/runtime/rpc/server/pairing/device-token-hash'
import { NODE_PAIRED_E2EE_PRIMITIVES } from '../../src/shared/remote-runtime/e2ee/node/paired-e2ee-node-primitives'
import { createPairedE2EEClientHandshake } from '../../src/shared/remote-runtime/e2ee/paired-e2ee-client-handshake'
import { parseRemoteRuntimeJsonText } from '../../src/shared/remote-runtime/requests/remote-runtime-request-frames'
import {
  REMOTE_RUNTIME_MAX_WEBSOCKET_FRAME_BYTES,
  REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES,
  serializeRemoteRuntimePayload
} from '../../src/shared/remote-runtime/remote-runtime-memory-limits'
import { type Credential, decodeCredential, encodeCredential } from './credential'

function exchange(remote: Credential, request: unknown): Promise<unknown> {
  const payload = serializeRemoteRuntimePayload(
    request,
    REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES
  )
  const handshake = createPairedE2EEClientHandshake({
    framing: 'v2',
    transport: 'direct',
    primitives: NODE_PAIRED_E2EE_PRIMITIVES,
    hostPublicKeyB64: remote.key,
    parseJson: parseRemoteRuntimeJsonText
  })

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${remote.host}:${remote.port}`, {
      perMessageDeflate: false,
      handshakeTimeout: 5000,
      maxPayload: REMOTE_RUNTIME_MAX_WEBSOCKET_FRAME_BYTES
    })
    let stage: 'hello' | 'auth' | 'response' = 'hello'
    let unavailable = false
    const timeout = setTimeout(() => {
      unavailable = true
      ws.terminate()
    }, 20_000)
    ws.once('close', () => {
      clearTimeout(timeout)
      reject(
        new Error(
          unavailable || stage === 'response'
            ? '远程连接中断'
            : stage === 'auth'
              ? '主机未确认设备授权，请重新检查配对'
              : '无法连接主机，请检查地址、配对和授权状态'
        )
      )
    })
    ws.once('error', () => {
      unavailable = stage !== 'auth'
      ws.terminate()
    })
    ws.once('open', () => ws.send(handshake.helloText()))
    ws.on('message', (raw, binary) => {
      try {
        if (binary) {
          return ws.terminate()
        }
        const frame = raw.toString()
        if (stage === 'hello') {
          if (handshake.acceptReadyText(frame) !== 'accepted') {
            return ws.terminate()
          }
          stage = 'auth'
          void handshake
            .sealAuth({ kind: 'token', deviceToken: remote.token })
            .then((auth) => ws.send(auth))
            .catch(() => ws.terminate())
          return
        }
        const text = handshake.channel.openText(frame)
        if (!text) {
          return ws.terminate()
        }
        if (stage === 'auth') {
          if (handshake.classifyAuthReply(text).kind !== 'authenticated') {
            return ws.terminate()
          }
          stage = 'response'
          ws.send(handshake.channel.sealText(payload))
          return
        }
        const data = parseRemoteRuntimeJsonText(text)
        if (data && typeof data === 'object' && 'ok' in data && data.ok === true) {
          resolve('result' in data ? data.result : undefined)
        } else {
          reject(new Error('主机未确认请求，请核对主机状态'))
        }
        ws.close()
      } catch {
        ws.terminate()
      }
    })
  })
}

export async function pairRemote(offer: string): Promise<string> {
  const invitation = decodeCredential(offer, 'offer')
  const { token } = mintDeviceCredential()
  const result = await exchange(invitation, { deviceToken: token })
  if (
    !result ||
    typeof result !== 'object' ||
    !('deviceId' in result) ||
    result.deviceId !== invitation.deviceId
  ) {
    throw new Error('配对请求未确认')
  }
  return encodeCredential({ ...invitation, kind: 'connection', token })
}

export function remoteIdentity(connection: string) {
  const { deviceId, token } = decodeCredential(connection, 'connection')
  return { deviceId, code: hashPairingToken(token).slice(0, 12) }
}

export async function callRemote(connection: string, request: unknown): Promise<unknown> {
  return exchange(decodeCredential(connection, 'connection'), request)
}

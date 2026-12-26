import { useEffect, useState } from 'react'
import type { Computer } from '../../protocol/tailnet'

export function ConnectionInfo({ alias }: { alias: string }) {
  const [peer, setPeer] = useState<Computer | null>()
  useEffect(() => {
    let live = true
    void window.nexus
      .computer(alias)
      .then((value) => {
        if (live) {
          setPeer(value)
        }
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [alias])
  if (!peer) {
    return null
  }
  return (
    <dl className="grid select-text grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
      {peer.os && (
        <>
          <dt className="text-muted-foreground">操作系统</dt>
          <dd>{peer.os}</dd>
        </>
      )}
      <dt className="text-muted-foreground">Tailscale 地址</dt>
      <dd>{peer.address}</dd>
      {peer.dns && (
        <>
          <dt className="text-muted-foreground">MagicDNS</dt>
          <dd className="break-all">{peer.dns}</dd>
        </>
      )}
      {alias && (
        <>
          <dt className="text-muted-foreground">连接路径</dt>
          <dd>{peer.path}</dd>
        </>
      )}
    </dl>
  )
}

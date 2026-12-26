const orcaListenerPorts = new Map<number, number>()

/** Marks a host port as an Orca control/proxy listener that paired browser tunnels must not reach. */
export function reserveBrowserTunnelOrcaListenerPort(port: number): () => void {
  orcaListenerPorts.set(port, (orcaListenerPorts.get(port) ?? 0) + 1)
  let released = false
  return () => {
    if (released) {
      return
    }
    released = true
    const count = (orcaListenerPorts.get(port) ?? 1) - 1
    if (count <= 0) {
      orcaListenerPorts.delete(port)
    } else {
      orcaListenerPorts.set(port, count)
    }
  }
}

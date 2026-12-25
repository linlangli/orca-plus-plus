export const previewPartition = 'persist:nexus-preview'
export function safePage(address: string) {
  try {
    const u = new URL(address)
    return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password
  } catch {
    return false
  }
}

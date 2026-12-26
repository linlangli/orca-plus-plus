// Two independent FNV lanes plus length reduce collisions that could hide external writes and permit silent overwrite (#7265).
export function getDiskBaselineSignature(content: string): string {
  return new DiskBaselineSignatureBuilder().update(content).digest()
}

/** The same signature fed in pieces, so a large file can be hashed between yields. */
export class DiskBaselineSignatureBuilder {
  private hashA = 2166136261
  private hashB = 84696351
  private length = 0

  update(chunk: string): this {
    let hashA = this.hashA
    let hashB = this.hashB
    for (let i = 0; i < chunk.length; i += 1) {
      const code = chunk.charCodeAt(i)
      hashA ^= code
      hashA = Math.imul(hashA, 16777619)
      hashB = Math.imul(hashB ^ code, 1099511627)
    }
    this.hashA = hashA
    this.hashB = hashB
    this.length += chunk.length
    return this
  }

  digest(): string {
    return `${(this.hashA >>> 0).toString(16)}-${(this.hashB >>> 0).toString(16)}-${this.length.toString(16)}`
  }
}

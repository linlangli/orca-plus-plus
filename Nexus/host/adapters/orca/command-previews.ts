import { redactString } from '../../../core/shared/observability/redactor'
import { sliceTailAtCodeUnitLimit } from '../../../core/shared/text/surrogate-safe-text-slice'

const capacity = 64 * 1024
export class CommandPreviews {
  private readonly commands = new Map<
    number,
    { buffer: string; end: number; cut: boolean; started: number }
  >()
  constructor(private readonly changed: () => void) {}
  start(step: number) {
    if (this.commands.size < 4 && !this.commands.has(step)) {
      this.commands.set(step, { buffer: '', end: 0, cut: false, started: Date.now() })
    }
  }
  finish(step: number) {
    const pending = this.commands.get(step)
    this.commands.delete(step)
    if (!pending) {
      return
    }
    return pending.cut ? `${pending.buffer.slice(0, pending.end)}\n[输出已截断]` : pending.buffer
  }
  append(step: number, delta: string) {
    const pending = this.commands.get(step)
    if (!pending || pending.cut || !delta) {
      return
    }
    const room = capacity - pending.buffer.length
    pending.cut = delta.length > room
    const chunk = delta.slice(0, room)
    const line = chunk.lastIndexOf('\n')
    const offset = pending.buffer.length
    pending.buffer += chunk
    // Publish complete lines only so a credential split across frames is redacted as a unit.
    if (line !== -1 || pending.cut) {
      if (line !== -1) {
        pending.end = offset + line + 1
      }
      this.changed()
    }
  }
  snapshot() {
    if (!this.commands.size) {
      return
    }
    return Array.from(this.commands, ([step, { buffer, end, cut, started }]) => {
      const text = redactString(buffer.slice(0, end))
      const tail = sliceTailAtCodeUnitLimit(text, 4096)
      return {
        step,
        elapsed: Math.max(0, Date.now() - started),
        output: tail,
        cut,
        partial: text.length > tail.length
      }
    })
  }
}

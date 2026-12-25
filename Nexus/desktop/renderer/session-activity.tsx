import { LoaderCircle, ShieldCheck } from 'lucide-react'
import type { Session } from '../../protocol'
import { busy } from './session-state'
export function Activity({ items }: { items: Session[] }) {
  if (items.some((s) => s.status === 'approval')) {
    return <ShieldCheck aria-label="等待审批" className="size-3.5 text-status-warning-foreground" />
  }
  if (items.some(busy)) {
    return <LoaderCircle aria-label="执行中" className="size-3 animate-spin" />
  }
  return null
}

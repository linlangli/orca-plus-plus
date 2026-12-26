import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function AccessRefresh({
  label,
  busy,
  disabled,
  onRefresh
}: {
  label: string
  busy: boolean
  disabled?: boolean
  onRefresh: () => void
}) {
  return (
    <Button
      type="button"
      variant="ghost-muted"
      size="icon-sm"
      aria-label={label}
      title={label}
      disabled={disabled || busy}
      onClick={onRefresh}
    >
      <RefreshCw className={busy ? 'motion-safe:animate-spin' : ''} />
    </Button>
  )
}

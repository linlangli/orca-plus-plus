import { Button } from '@/components/ui/button'
type Preset = { name: string; endpoint: string }
export function ImportResult({
  summary,
  pending,
  select
}: {
  summary: string
  pending: Preset[]
  select: (r: Preset) => void
}) {
  return (
    <>
      <p role="status" className="mt-2 text-muted-foreground">
        {summary}
      </p>
      {pending.map((r) => (
        <Button key={r.name + r.endpoint} size="sm" variant="secondary" onClick={() => select(r)}>
          补全 {r.name}
        </Button>
      ))}
    </>
  )
}

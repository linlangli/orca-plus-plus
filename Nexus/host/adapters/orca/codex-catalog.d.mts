export function listCodexModelPages(
  send: (params: Record<string, unknown>) => Promise<unknown>
): Promise<{ complete: boolean; models: { id: string; efforts: { value: string }[] }[] }>
export function readCodexContextUsage(
  params: unknown,
  at: number
): {
  used:
    | { kind: 'report'; usedTokens: number; windowTokens: number; percentage: number }
    | { kind: 'unknown' }
} | null

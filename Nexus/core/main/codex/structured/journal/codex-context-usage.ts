import type { AgentSessionContextUsage } from '../../../../shared/agent-session/conversation-context/agent-session-context-usage'
import { readRecord } from '../../app-server/codex-item-field-readers'

function positiveCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

// last.totalTokens measures context, including after compaction; total is cumulative thread spend.
export function readCodexContextUsage(
  params: unknown,
  capturedAt: number
): AgentSessionContextUsage | null {
  const usage = readRecord(readRecord(params).tokenUsage)
  // Every request reads at least the instructions, so zero is no measurement.
  const usedTokens = positiveCount(readRecord(usage.last).totalTokens)
  if (usedTokens === null) {
    return null
  }
  const windowTokens = positiveCount(usage.modelContextWindow)
  if (windowTokens === null) {
    // The reading the journal already holds may be measured against another model's window.
    return { used: { kind: 'unknown', capturedAt } }
  }
  return {
    used: {
      kind: 'report',
      // The frame names no model.
      model: 'unknown',
      usedTokens,
      windowTokens,
      percentage: Math.round((usedTokens / windowTokens) * 100),
      categories: [],
      capturedAt
    }
  }
}

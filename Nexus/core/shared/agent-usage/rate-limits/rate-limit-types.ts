export type RateLimitWindow = {
  /** Percentage of the window consumed (0–100). */
  usedPercent: number
  /** Window duration in minutes: 300 (5h) or 10080 (7d). */
  windowMinutes: number
  /** Unix ms timestamp when the window resets, if known. */
  resetsAt: number | null
  /** Human-readable reset description, e.g. "2:30 PM" or "Thu". */
  resetDescription: string | null
}

export type RateLimitBucket = RateLimitWindow & {
  name: string
  /** Named quota pool shared by sibling models (e.g. Antigravity model groups). */
  group?: string
  /** Window label reported by the provider when the duration is unknown. */
  windowName?: string
}

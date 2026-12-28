import type { countTokens as count } from 'gpt-tokenizer/encoding/o200k_base'
let counter: typeof count | undefined

export async function prepareTokenEstimate() {
  if (!counter) {
    const module = await import('gpt-tokenizer/encoding/o200k_base').catch(() => undefined)
    counter = module?.countTokens
  }
}

export function estimateTokens(content: string[]) {
  const countTokens = counter
  if (!countTokens) {
    return undefined
  }
  try {
    return content.reduce(
      (sum, text) => sum + countTokens(text, { disallowedSpecial: new Set<string>() }),
      0
    )
  } catch {
    return undefined
  }
}

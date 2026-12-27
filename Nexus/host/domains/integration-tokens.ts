import { countTokens } from 'gpt-tokenizer/encoding/o200k_base'

export function estimateTokens(content: string[]) {
  try {
    return content.reduce(
      (sum, text) => sum + countTokens(text, { disallowedSpecial: new Set<string>() }),
      0
    )
  } catch {
    return undefined
  }
}

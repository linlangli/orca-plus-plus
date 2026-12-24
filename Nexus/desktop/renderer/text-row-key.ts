export function createTextRowKey() {
  const counts = new Map<string, number>()
  return (text: string) => {
    const occurrence = counts.get(text) ?? 0
    counts.set(text, occurrence + 1)
    return `${occurrence}:${text}`
  }
}

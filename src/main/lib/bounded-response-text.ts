export async function readBoundedResponseText(
  response: Response,
  maxBytes: number,
  errorMessage: string
): Promise<string> {
  if (!response.body) {
    return ''
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) {
        return text + decoder.decode()
      }
      bytes += chunk.value.byteLength
      if (bytes > maxBytes) {
        throw new Error(errorMessage)
      }
      text += decoder.decode(chunk.value, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

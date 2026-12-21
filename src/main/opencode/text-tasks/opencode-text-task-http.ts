import { readBoundedResponseText } from '../../lib/bounded-response-text'
import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { MAX_SOURCE_CONTROL_AGENT_OUTPUT_BYTES } from '../../text-generation/execution/source-control-generation-limits'

const envelope = lazyZodSchema(() => z.looseObject({ data: z.unknown().optional() }))

function unwrap(value: unknown): unknown {
  const parsed = envelope.safeParse(value)
  return parsed.success && parsed.data.data !== undefined ? parsed.data.data : value
}

export function openCodeTextTaskUrl(url: string, path: string, version: 'v1' | 'v2'): string {
  return version === 'v1' ? url.replace(/\/$/, '') + path : new URL(path, url).toString()
}

export function createOpenCodeTextTaskHttp(
  url: string,
  password: string | undefined,
  query: string,
  username = 'opencode',
  version: 'v1' | 'v2' = 'v1'
) {
  const headers = {
    ...(password
      ? { authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` }
      : {}),
    'content-type': 'application/json'
  }
  const requestRaw = async (
    method: string,
    path: string,
    body: unknown,
    signal: AbortSignal
  ): Promise<unknown> => {
    const response = await fetch(openCodeTextTaskUrl(url, `${path}${query}`, version), {
      method,
      headers,
      signal,
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error('OpenCode rejected the text generation request')
    }
    const text = await readBoundedResponseText(
      response,
      MAX_SOURCE_CONTROL_AGENT_OUTPUT_BYTES,
      'OpenCode text generation exceeded its output limit'
    )
    return text ? JSON.parse(text) : undefined
  }
  const request: typeof requestRaw = async (...args) => unwrap(await requestRaw(...args))
  return { headers, request, requestRaw }
}

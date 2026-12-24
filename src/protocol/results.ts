/** Result schemas and value conversion for the search and dispatch tools. */

import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { JsonValue } from '../config/schema.js'
import type { ProxySearchResultValue } from '../types/index.js'
import { isRecord } from './events.js'

export function proxyStateMeta(value: ProxySearchResultValue): JsonValue {
  // Presentation meta never reaches the model, so it can afford the cumulative
  // list: resume restores the full discovery state from the latest entry even
  // when older events were compacted away.
  return {
    protocol: value.protocol,
    action: value.action,
    discoveredTools: [...value.allDiscoveredTools],
  }
}

export const proxyResultSchema = {
  type: 'object',
  additionalProperties: true,
} as const

export function proxyContent(value: unknown): ContentBlock[] {
  if (!isRecord(value) || !Array.isArray(value.content)) {
    return [{ type: 'text', text: JSON.stringify(value) }]
  }
  return value.content as ContentBlock[]
}

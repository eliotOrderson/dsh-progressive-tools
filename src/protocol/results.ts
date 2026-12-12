/**
 * Result schemas and value conversion for the search and dispatch tools.
 * The stable-proxy value is projected; the legacy v1 value stays verbatim.
 */

import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import type { JsonValue } from '../config/schema.js'
import type { ProxySearchResultValue, SearchResultValue } from '../types/index.js'
import { isRecord, parseSnapshot } from './events.js'

export function legacyStateMeta(value: SearchResultValue): JsonValue {
  return {
    protocol: value.protocol,
    state: value.state as unknown as JsonValue,
  }
}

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

const activeGroupSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    activatedAtTurn: { type: 'integer', required: true },
    lastUsedTurn: { type: 'integer', required: true },
  },
} as const

export const legacySearchResultSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    protocol: { type: 'string', enum: ['dsh-progressive-tools/v1'], required: true },
    action: { type: 'string', enum: ['search', 'status', 'reset'], required: true },
    query: { type: 'string', required: true },
    matches: {
      type: 'array',
      required: true,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          group: { type: 'string', required: true },
          description: { type: 'string', required: true },
          score: { type: 'number', required: true },
          estimatedTokens: { type: 'integer', required: true },
          tools: { type: 'array', items: { type: 'string' }, required: true },
        },
      },
    },
    activatedGroups: { type: 'array', items: { type: 'string' }, required: true },
    evictedGroups: { type: 'array', items: { type: 'string' }, required: true },
    activeGroups: { type: 'array', items: { type: 'string' }, required: true },
    activeTools: { type: 'array', items: { type: 'string' }, required: true },
    estimatedActiveTokens: { type: 'integer', required: true },
    estimatedCatalogTokens: { type: 'integer', required: true },
    estimatedSavedTokens: { type: 'integer', required: true },
    catalogTools: { type: 'integer', required: true },
    state: {
      type: 'object',
      additionalProperties: false,
      required: true,
      properties: {
        activeGroups: { type: 'array', items: activeGroupSchema, required: true },
      },
    },
  },
} as const

export const proxyResultSchema = {
  type: 'object',
  additionalProperties: true,
} as const

export function legacyResultFromExecution(result: Readonly<ToolExecutionResult>): SearchResultValue | undefined {
  if (result.isError || !isRecord(result.value) || result.value.protocol !== 'dsh-progressive-tools/v1') {
    return undefined
  }
  const snapshot = parseSnapshot(result.value.state)
  if (snapshot === undefined) return undefined
  return result.value as unknown as SearchResultValue
}

export function proxyContent(value: unknown): ContentBlock[] {
  if (!isRecord(value) || !Array.isArray(value.content)) {
    return [{ type: 'text', text: JSON.stringify(value) }]
  }
  return value.content as ContentBlock[]
}

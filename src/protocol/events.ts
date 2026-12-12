/**
 * Session event parsing: turn/time extraction, nested dispatch discovery, and
 * definition visibility tracking. Deliberately tolerant of older log shapes.
 */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ActiveGroupState, StateSnapshot, ToolSchemaView } from '../types/index.js'
import { SEARCH_PROTOCOL_V3 } from './projection.js'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return undefined
  }
}

function parseActiveGroup(value: unknown): ActiveGroupState | undefined {
  if (!isRecord(value)
    || typeof value.id !== 'string'
    || !Number.isSafeInteger(value.activatedAtTurn)
    || !Number.isSafeInteger(value.lastUsedTurn)) return undefined
  return {
    id: value.id,
    activatedAtTurn: value.activatedAtTurn as number,
    lastUsedTurn: value.lastUsedTurn as number,
  }
}

export function parseSnapshot(value: unknown): StateSnapshot | undefined {
  if (!isRecord(value) || !Array.isArray(value.activeGroups)) return undefined
  const activeGroups: ActiveGroupState[] = []
  for (const candidate of value.activeGroups) {
    const parsed = parseActiveGroup(candidate)
    if (parsed === undefined) return undefined
    activeGroups.push(parsed)
  }
  return { activeGroups }
}

export function snapshotFromSearchValue(value: unknown): StateSnapshot | undefined {
  if (!isRecord(value) || value.protocol !== 'dsh-progressive-tools/v1') return undefined
  return parseSnapshot(value.state)
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.every(item => typeof item === 'string')) return undefined
  return value as string[]
}

export function discoveredFromSearchValue(value: unknown): string[] | undefined {
  if (!isRecord(value)) return undefined
  if (value.protocol !== 'dsh-progressive-tools/v2' && value.protocol !== SEARCH_PROTOCOL_V3) return undefined
  // Cumulative lists (older results, presentation meta) take priority; newer
  // rendered results carry per-call increments that union across events.
  const cumulative = stringArray(value.allDiscoveredTools)
  if (cumulative !== undefined) return cumulative
  const increment = stringArray(value.discoveredTools)
  if (increment !== undefined) return increment
  const names = new Set<string>()
  if (Array.isArray(value.families)) {
    for (const family of value.families) {
      if (!isRecord(family) || !Array.isArray(family.tools)) continue
      for (const tool of family.tools) {
        if (typeof tool === 'string') names.add(tool)
        else if (isRecord(tool) && typeof tool.name === 'string') names.add(tool.name)
      }
    }
  }
  if (Array.isArray(value.matches)) {
    for (const match of value.matches) {
      if (!isRecord(match)) continue
      if (typeof match.name === 'string') names.add(match.name)
      for (const name of stringArray(match.groupTools) ?? []) names.add(name)
    }
  }
  return names.size > 0 ? [...names] : undefined
}

export function statusFromSearchValue(value: unknown): boolean {
  return isRecord(value)
    && (value.protocol === 'dsh-progressive-tools/v2' || value.protocol === SEARCH_PROTOCOL_V3)
    && value.action === 'status'
}

export function textContentValue(content: unknown): unknown {
  if (!Array.isArray(content)) return undefined
  const first = content[0]
  return isRecord(first) && first.type === 'text' ? parseJson(first.text) : undefined
}

export function nestedDispatch(event: unknown): {
  name: string
  arguments: unknown
  content: unknown
  meta: unknown
} | undefined {
  if (!isRecord(event)
    || (event.type !== 'tool/ptc-dispatch' && event.type !== 'tool/code-dispatch')
    || !isRecord(event.data)
    || event.data.isError !== false
    || typeof event.data.name !== 'string') return undefined
  // Older log-only records may survive migration as ignorable events.
  return {
    name: event.data.name,
    arguments: event.data.arguments,
    content: event.data.content,
    meta: event.data.meta,
  }
}

export function toolResultContent(message: unknown): { callId: string; isError: boolean; value: unknown } | undefined {
  if (!isRecord(message) || !isRecord(message.source) || typeof message.source.callId !== 'string') return undefined
  if (!Array.isArray(message.content)) return undefined
  const block = message.content[0]
  // Older logs wrap the model content in a tool-result block. Current host
  // messages carry that content directly and put isError on the message.
  if (isRecord(block) && block.type === 'tool-result') {
    return {
      callId: message.source.callId,
      isError: block.isError === true,
      value: textContentValue(block.content),
    }
  }
  return {
    callId: message.source.callId,
    isError: message.isError === true,
    value: textContentValue(message.content),
  }
}

/**
 * Definition ids whose full text is still on the model-visible surface. Only the
 * first stored result for a call counts, and only while its content is intact:
 * compaction and pruner rewrites remove the text without rewriting the event's
 * metadata. Nested run_code results never count because the program decides
 * whether the model sees their text.
 */
export function seenDefinitionIds(agent: Agent): Set<string> {
  const visible = new Map<string, string>()
  for (const message of agent.session.deriveMessages()) {
    const result = toolResultContent(message)
    if (result !== undefined) visible.set(result.callId, JSON.stringify((message as { content?: unknown }).content))
  }
  const stored = new Map<string, { readonly content: string; readonly meta: unknown }>()
  for (const event of agent.session.snapshotEvents()) {
    if (event.type !== 'tool/result') continue
    const data = (event as unknown as { data?: unknown }).data
    if (!isRecord(data) || !isRecord(data.message)) continue
    const result = toolResultContent(data.message)
    if (result === undefined || stored.has(result.callId)) continue
    stored.set(result.callId, { content: JSON.stringify(data.message.content), meta: data.meta })
  }
  const ids = new Set<string>()
  for (const [callId, entry] of stored) {
    if (visible.get(callId) !== entry.content) continue
    addDefinitionIds(ids, entry.meta)
  }
  return ids
}

function addDefinitionIds(target: Set<string>, meta: unknown): void {
  if (!isRecord(meta)) return
  for (const id of stringArray(meta.definitions) ?? []) target.add(id)
}

export function skillNameFromArguments(value: unknown): string | undefined {
  const parsed = parseJson(value)
  if (!isRecord(parsed)) return undefined
  if (typeof parsed.name === 'string') return parsed.name
  if (typeof parsed.skill === 'string') return parsed.skill
  return undefined
}

export function eventTurn(event: unknown): number {
  if (!isRecord(event) || !isRecord(event.data) || !Number.isSafeInteger(event.data.turn)) return 0
  return event.data.turn as number
}

export function cloneSchemas(
  value: readonly { name: string; description: string; parameters: Record<string, unknown> }[],
): ToolSchemaView[] {
  return value.map(schema => ({
    name: schema.name,
    description: schema.description,
    parameters: schema.parameters,
  }))
}

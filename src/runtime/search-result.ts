/**
 * Stable search result shaping and the two search-tool bodies. The canonical
 * value carries everything resume needs; the rendered text is derived later.
 */

import type { InferValue, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { estimateSchemaTokens } from '../catalog/build.js'
import { searchTools } from '../catalog/search.js'
import type { JsonValue } from '../config/schema.js'
import { cloneSchemas, discoveredFromSearchValue, isRecord, seenDefinitionIds } from '../protocol/events.js'
import { definitionIdsOf, projectSearch, SEARCH_PROTOCOL_V3 } from '../protocol/projection.js'
import { legacySearchResultSchema, proxyResultSchema, proxyStateMeta } from '../protocol/results.js'
import type { DeferredGroupSummary, DeferredToolMatch, ProxySearchResultValue } from '../types/index.js'
import { latestTurn } from './agent-state.js'
import type { AgentState } from './agent-state.js'
import { proposeSearch } from './progressive.js'
import { prepareDynamicState, prepareStableState } from './restriction.js'
import type { Runtime } from './install.js'

export interface SearchArguments {
  readonly query?: string
  readonly action?: 'search' | 'status'
  readonly max_results?: number
  readonly reload?: boolean
}

export interface LegacySearchArguments {
  readonly query?: string
  readonly action?: 'search' | 'status' | 'reset'
  readonly max_results?: number
}

function clampLimit(runtime: Runtime, requested: number | undefined): number {
  if (requested === undefined) return runtime.config.maxResults
  return Math.min(Math.max(requested, 1), runtime.config.maxResults)
}

export function searchPresentationMeta(runtime: Runtime, value: unknown): JsonValue {
  if (isV3Record(value)) {
    const resume = typeof value.resume === 'string' ? value.resume : ''
    const pending = runtime.pendingCumulative.get(resume)
    const discovered = pending?.names ?? discoveredFromSearchValue(value) ?? []
    const omitted = pending?.omittedDefinitionTokens ?? 0
    return {
      protocol: SEARCH_PROTOCOL_V3,
      action: value.action === 'status' ? 'status' : 'search',
      discoveredTools: [...discovered],
      definitions: definitionIdsOf(value),
      omittedDefinitionTokens: omitted,
      estimatedSavedTokens: omitted,
    }
  }
  return proxyStateMeta(value as unknown as ProxySearchResultValue)
}

function isV3Record(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && value.protocol === SEARCH_PROTOCOL_V3
}

function currentSearchResult(
  runtime: Runtime,
  state: AgentState,
  callId: string,
  action: 'search' | 'status',
  query: string,
  matches: readonly DeferredToolMatch[],
  reload: boolean,
): Record<string, unknown> {
  const config = runtime.config
  const resume = String(callId)
  if (action === 'status') {
    runtime.pendingCumulative.set(resume, {
      names: [...state.discovered].sort(),
      omittedDefinitionTokens: state.progressive.catalog.totalEstimatedTokens,
    })
    return {
      protocol: SEARCH_PROTOCOL_V3,
      mode: 'stable-proxy',
      action,
      query: '',
      matches: [],
      families: [],
      groups: deferredGroupSummaries(state),
      instruction: `Use ${config.toolName} with a task-oriented query to load exact deferred definitions. Status does not repeat parameter schemas.`,
      resume,
    }
  }
  const projected = projectSearch({
    query,
    ranked: matches,
    guidance: state.guidance,
    seenDefinitions: seenDefinitionIds(state.agent),
    reload,
    repeatDefinitions: config.repeatDefinitions,
    maxResultCharacters: config.maxResultCharacters,
    familyDiscovery: config.familyDiscovery,
    skillGranted: state.skillGranted,
    dispatchToolName: config.dispatchToolName,
    searchToolName: config.toolName,
    markerSalt: state.markerSalt,
  })
  const cumulative = new Set(state.discovered)
  for (const name of projected.discoveredNames) cumulative.add(name)
  runtime.pendingCumulative.set(resume, {
    names: [...cumulative].sort(),
    omittedDefinitionTokens: state.progressive.catalog.totalEstimatedTokens,
  })
  return { ...projected.result, resume }
}

function deferredGroupSummaries(state: AgentState): DeferredGroupSummary[] {
  return [...state.progressive.catalog.groups.values()]
    .map(group => ({
      id: group.id,
      description: group.description.slice(0, 180),
      tools: group.tools.map(tool => tool.name),
    }))
    .sort((left, right) => left.id.localeCompare(right.id))
}

function stableSearchResult(
  runtime: Runtime,
  state: AgentState,
  action: 'search' | 'status',
  query: string,
  matches: readonly DeferredToolMatch[],
): ProxySearchResultValue {
  const config = runtime.config
  // A search discovers the matched tools and their whole families, so one
  // query opens a plugin's full surface instead of only its top-ranked slice.
  const newlyDiscovered = new Set<string>()
  for (const match of matches) {
    if (!state.discovered.has(match.name)) newlyDiscovered.add(match.name)
    for (const sibling of match.groupTools) {
      if (!state.discovered.has(sibling)) newlyDiscovered.add(sibling)
    }
  }
  const allDiscovered = new Set(state.discovered)
  for (const name of newlyDiscovered) allDiscovered.add(name)
  const stableSchemas = cloneSchemas(state.agent.ctx.tools.schemas(state.agent))
    .filter(schema => state.stableNames?.has(schema.name))
  const estimatedVisibleTokens = stableSchemas.reduce(
    (total, schema) => total + estimateSchemaTokens(schema, config.charactersPerToken),
    0,
  )
  return {
    protocol: 'dsh-progressive-tools/v2',
    mode: 'stable-proxy',
    action,
    query,
    matches,
    ...(action === 'status' ? { groups: deferredGroupSummaries(state) } : {}),
    stableTools: [...state.stableNames ?? []].sort(),
    discoveredTools: [...newlyDiscovered].sort(),
    discoveredCount: allDiscovered.size,
    allDiscoveredTools: [...allDiscovered].sort(),
    catalogTools: state.progressive.catalog.tools.size,
    estimatedVisibleTokens,
    estimatedCatalogTokens: state.progressive.catalog.totalEstimatedTokens,
    estimatedSavedTokens: state.progressive.catalog.totalEstimatedTokens,
    instruction: action === 'search'
      ? `Call ${config.dispatchToolName} with the exact name in its "tool" field and arguments matching its parameters schema.`
      : `Use ${config.toolName} with a task-oriented query to load exact deferred definitions.`,
  }
}

export async function executeSearch(
  runtime: Runtime,
  args: SearchArguments,
  exec: ToolRunContext,
): Promise<InferValue<typeof proxyResultSchema>> {
  const config = runtime.config
  if (exec.agent === undefined) throw new Error(`${config.toolName} requires an agent-scoped execution`)
  const state = prepareStableState(runtime, exec.agent)
  const action = args.action ?? 'search'
  const query = args.query?.trim() ?? ''
  if (action === 'search' && query === '') throw new Error('query is required when action is search')
  const matches = action === 'search'
    ? searchTools(state.progressive.catalog, query, clampLimit(runtime, args.max_results))
    : []
  if (config.legacyResults) {
    return stableSearchResult(runtime, state, action, action === 'search' ? query : '', matches) as unknown as InferValue<typeof proxyResultSchema>
  }
  return currentSearchResult(runtime, state, exec.callId, action, query, matches, args.reload === true) as unknown as InferValue<typeof proxyResultSchema>
}

export async function executeLegacySearch(
  runtime: Runtime,
  args: LegacySearchArguments,
  exec: ToolRunContext,
): Promise<InferValue<typeof legacySearchResultSchema>> {
  const config = runtime.config
  if (exec.agent === undefined) throw new Error(`${config.toolName} requires an agent-scoped execution`)
  const state = prepareDynamicState(runtime, exec.agent, latestTurn(exec.agent))
  const action = args.action ?? 'search'
  const query = args.query?.trim() ?? ''
  if (action === 'search' && query === '') throw new Error('query is required when action is search')
  return proposeSearch(
    state.progressive,
    action,
    query,
    clampLimit(runtime, args.max_results),
    config,
  ) as InferValue<typeof legacySearchResultSchema>
}

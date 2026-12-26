/**
 * Search result shaping and the search-tool body. The canonical value carries
 * everything resume needs; the rendered text is derived later.
 */

import type { InferValue, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { estimateSchemaTokens } from '../catalog/build.js'
import { searchTools } from '../catalog/search.js'
import type { JsonValue } from '../config/schema.js'
import { cloneSchemas, discoveredFromSearchValue, isRecord, seenDefinitionIds } from '../protocol/events.js'
import { definitionIdsOf, projectSearch, SEARCH_PROTOCOL_V3 } from '../protocol/projection.js'
import { proxyResultSchema, proxyStateMeta } from '../protocol/results.js'
import type { DeferredToolMatch, ProxySearchResultValue } from '../types/index.js'
import type { AgentState } from './agent-state.js'
import { prepareStableState } from './restriction.js'
import { classifyToolTarget } from './target.js'
import type { Runtime } from './install.js'

export interface SearchArguments {
  readonly query?: string
  readonly tool_schema?: boolean
  readonly family?: boolean
}

export function searchPresentationMeta(runtime: Runtime, value: unknown): JsonValue {
  if (isV3Record(value)) {
    const resume = typeof value.resume === 'string' ? value.resume : ''
    const pending = runtime.pendingCumulative.get(resume)
    const discovered = pending?.names ?? discoveredFromSearchValue(value) ?? []
    const directCallable = pending?.directCallable
    const omitted = pending?.omittedDefinitionTokens ?? 0
    return {
      protocol: SEARCH_PROTOCOL_V3,
      action: 'search',
      discoveredTools: [...discovered],
      ...(directCallable === undefined ? {} : { directCallableTools: [...directCallable] }),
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

function effectiveDirectCallable(state: AgentState, names: Iterable<string>): string[] {
  return [...new Set(names)]
    .filter(name => classifyToolTarget(state, name) === 'deferred')
    .sort()
}

function currentSearchResult(
  runtime: Runtime,
  state: AgentState,
  callId: string,
  query: string,
  matches: readonly DeferredToolMatch[],
  forceFull: boolean,
  showFamily: boolean,
): Record<string, unknown> {
  const config = runtime.config
  const resume = String(callId)
  const projected = projectSearch({
    query,
    ranked: matches,
    guidance: state.guidance,
    seenDefinitions: seenDefinitionIds(state.agent),
    forceFull,
    showFamily,
    repeatDefinitions: config.repeatDefinitions,
    maxResultCharacters: config.maxResultCharacters,
    familyDiscovery: config.familyDiscovery,
    skillGranted: state.skillGranted,
    dispatchToolName: config.dispatchToolName,
    mode: config.mode,
    markerSalt: state.markerSalt,
  })
  const cumulative = new Set(state.discovered)
  for (const name of projected.discoveredNames) cumulative.add(name)
  const directCallable = config.mode.includes('native-call')
    ? effectiveDirectCallable(state, [...state.directCallable, ...projected.loadedNames])
    : undefined
  runtime.pendingCumulative.set(resume, {
    names: [...cumulative].sort(),
    omittedDefinitionTokens: state.catalog.totalEstimatedTokens,
    ...(directCallable === undefined ? {} : { directCallable: [...directCallable].sort() }),
  })
  return {
    ...projected.result,
    ...(directCallable === undefined ? {} : { directCallableTools: [...directCallable].sort() }),
    resume,
  }
}

function stableSearchResult(
  runtime: Runtime,
  state: AgentState,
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
  const stableSchemas = cloneSchemas(state.agent.ctx.tools.getAll(state.agent))
    .filter(schema => state.stableNames?.has(schema.name))
  const estimatedVisibleTokens = stableSchemas.reduce(
    (total, schema) => total + estimateSchemaTokens(schema, config.charactersPerToken),
    0,
  )
  return {
    protocol: 'dsh-progressive-tools/v2',
    mode: 'stable-proxy',
    action: 'search',
    query,
    matches,
    stableTools: [...state.stableNames ?? []].sort(),
    discoveredTools: [...newlyDiscovered].sort(),
    discoveredCount: allDiscovered.size,
    allDiscoveredTools: [...allDiscovered].sort(),
    catalogTools: state.catalog.tools.size,
    estimatedVisibleTokens,
    estimatedCatalogTokens: state.catalog.totalEstimatedTokens,
    estimatedSavedTokens: state.catalog.totalEstimatedTokens,
    instruction: `Call ${config.dispatchToolName} with the exact name in its "tool" field and arguments matching its parameters schema.`,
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
  const query = args.query?.trim() ?? ''
  if (query === '') throw new Error('query must not be empty')
  const matches = searchTools(state.catalog, query, config.maxResults)
  if (config.legacyResults) {
    return stableSearchResult(runtime, state, query, matches) as unknown as InferValue<typeof proxyResultSchema>
  }
  return currentSearchResult(
    runtime,
    state,
    exec.callId,
    query,
    matches,
    args.tool_schema === true,
    args.family === true,
  ) as unknown as InferValue<typeof proxyResultSchema>
}

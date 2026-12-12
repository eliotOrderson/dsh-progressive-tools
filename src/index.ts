/**
 * Cache-stable progressive disclosure for the DeepSeek Harness tool registry.
 *
 * The default mode keeps one byte-stable model-facing surface and dispatches
 * deferred tools through the ordinary Harness execution pipeline. A legacy
 * dynamic mode remains available for deployments that require native schemas.
 */

import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { Agent, PreStepDecision } from '@deepseek-ai/dsh-agent'
import { scopeChainOf } from '@deepseek-ai/dsh-scope'
import { ToolCallId, HarnessError } from '@deepseek-ai/dsh-llm'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { ToolExecutionPipeline } from '@deepseek-ai/dsh-tools/pipeline'
import type {
  InferValue,
  JsonSchemaNode,
  ToolExecutionResult,
  ToolExecutionToken,
} from '@deepseek-ai/dsh-tools'
import {
  buildCatalog,
  estimateSchemaTokens,
  matchesToolName,
  searchTools,
} from './catalog.js'
import {
  CODING_PROFILE_PATTERNS,
  DEFAULT_ACTIVATION_GROUP_LIMIT,
  DEFAULT_ALWAYS_VISIBLE,
  DEFAULT_CAPABILITY_SUMMARY_CHARACTERS,
  DEFAULT_CHARACTERS_PER_TOKEN,
  DEFAULT_AUTOLOAD_MAX_TOOLS,
  DEFAULT_DEFER_TOOL_GUIDANCE,
  DEFAULT_DISPATCH_TOOL_NAME,
  DEFAULT_FAMILY_DISCOVERY,
  DEFAULT_GROUPS,
  DEFAULT_LEGACY_RESULTS,
  DEFAULT_MAX_ACTIVE_GROUPS,
  DEFAULT_MAX_ACTIVE_TOOL_TOKENS,
  DEFAULT_MAX_RESULT_CHARACTERS,
  DEFAULT_MAX_RESULTS,
  DEFAULT_MODE,
  DEFAULT_PROFILE,
  DEFAULT_REPEAT_DEFINITIONS,
  DEFAULT_REQUIRE_DISCOVERY,
  DEFAULT_RESULT_BUDGET,
  DEFAULT_RESULT_BUDGET_CHARACTERS,
  DEFAULT_RETENTION_TURNS,
  DEFAULT_SKILL_BINDINGS,
  DEFAULT_STATUS_GRANTS_DISCOVERY,
  DEFAULT_TOOL_NAME,
} from './defaults.js'
import {
  activateGroups,
  createProgressiveState,
  expireGroups,
  proposeSearch,
  restoreSnapshot,
  snapshotState,
  touchTool,
} from './state.js'
import type { ProgressiveState } from './state.js'
import {
  capabilitySummary,
  definitionIdsOf,
  DISPATCH_PROTOCOL_V1,
  DISPATCH_PROTOCOL_V2,
  projectSearch,
  SEARCH_PROTOCOL_V3,
} from './projection.js'
import { provideCatalogRemote } from './remote.js'
import { renderSearchText } from './format.js'
import { samePatterns, stableSurfaceNames } from './surface.js'
import { budgetDispatchContent, dropAgentResults, dropAllResults, readStoredResult } from './result-budget.js'
import type {
  ActiveGroupState,
  DeferredGroupSummary,
  DeferredToolMatch,
  FamilyDiscovery,
  ProgressiveMode,
  ProxySearchResultValue,
  RepeatDefinitions,
  ResolvedConfig,
  SearchResultValue,
  SkillBindingConfig,
  StateSnapshot,
  SurfaceProfile,
  ToolGroupConfig,
  ToolSchemaView,
} from './types.js'

export { buildCatalog, estimateSchemaTokens, searchCatalog, searchTools } from './catalog.js'
export {
  activateGroups,
  createProgressiveState,
  expireGroups,
  proposeSearch,
  restoreSnapshot,
  snapshotState,
  touchTool,
} from './state.js'
export type {
  ActiveGroupState,
  CatalogTool,
  DeferredGroupSummary,
  DeferredToolMatch,
  ProgressiveMode,
  ProxySearchResultValue,
  ResolvedConfig,
  SearchMatch,
  SearchResultValue,
  SkillBindingConfig,
  StateSnapshot,
  ToolCatalog,
  ToolGroup,
  ToolGroupConfig,
  ToolSchemaView,
} from './types.js'

type JsonValue = InferValue<{ type: 'json' }>

export const name = 'dsh-progressive-tools'
export const inject = ['tools', 'systemPrompt']

export interface Config {
  /** Stable proxy is cache-friendly; dynamic exposes changing native families. */
  readonly mode?: ProgressiveMode
  /** Registered discovery tool name. */
  readonly toolName?: string
  /** Registered stable dispatcher name. */
  readonly dispatchToolName?: string
  /** Tool-name wildcard patterns that stay directly visible. */
  readonly alwaysVisible?: readonly string[]
  /** Ordered family rules. The first matching family owns a tool. */
  readonly groups?: readonly ToolGroupConfig[]
  /** Successful skill calls that make bound tools dispatchable. */
  readonly skillBindings?: readonly SkillBindingConfig[]
  /** Maximum exact search matches returned to the caller. */
  readonly maxResults?: number
  /** Highest-ranked families activated by one dynamic-mode search. */
  readonly activationGroupLimit?: number
  /** Maximum retained active families in dynamic mode. */
  readonly maxActiveGroups?: number
  /** Approximate schema-token budget for active dynamic-mode families. */
  readonly maxActiveToolTokens?: number
  /** Dynamic-mode inactivity turns before expiry; zero disables expiry. */
  readonly retentionTurns?: number
  /** Schema characters represented by one estimated token. */
  readonly charactersPerToken?: number
  /** Require a successful search or skill binding before proxy dispatch. */
  readonly requireDiscovery?: boolean
  /** Let one status listing make every cataloged name dispatchable. */
  readonly statusGrantsDiscovery?: boolean
  /** Remove exact hidden tool guidance sections from the stable prompt. */
  readonly deferToolGuidance?: boolean
  /** Restore v2 search values and the v1 dispatch envelope that repeats content. */
  readonly legacyResults?: boolean
  /** Character budget for one stable search result. Schemas are not truncated. */
  readonly maxResultCharacters?: number
  /** Optional coding surface. Explicit alwaysVisible replaces the profile list. */
  readonly profile?: SurfaceProfile
  /** Return a short notice when the same definition is still in derived history. */
  readonly repeatDefinitions?: RepeatDefinitions
  /** Character budget for the frozen capability summary. */
  readonly capabilitySummaryCharacters?: number
  /** Budget model-visible direct dispatch text. Off until a measured deployment enables it. */
  readonly resultBudget?: boolean
  readonly resultBudgetCharacters?: number
  /** family keeps sibling discovery; matched discovers only returned schemas. */
  readonly familyDiscovery?: FamilyDiscovery
  /**
   * Load every deferred tool onto the frozen surface when the deferred catalog
   * is at most this size. Zero keeps the default search surface.
   */
  readonly autoloadMaxTools?: number
}

const groupConfigSchema = z.object({
  id: z.string().required(),
  description: z.string(),
  aliases: z.array(z.string()).default([]),
  include: z.array(z.string()).required(),
  exclude: z.array(z.string()).default([]),
})

const skillBindingSchema = z.object({
  skill: z.string().required(),
  groups: z.array(z.string()).required(),
})

export const Config = z.object({
  mode: z.string().default(DEFAULT_MODE),
  toolName: z.string().default(DEFAULT_TOOL_NAME),
  dispatchToolName: z.string().default(DEFAULT_DISPATCH_TOOL_NAME),
  // Volatile: the management page edits it while the plugin keeps running.
  alwaysVisible: z.array(z.string()).default([...DEFAULT_ALWAYS_VISIBLE]).volatile(),
  groups: z.array(groupConfigSchema).default(DEFAULT_GROUPS.map(group => ({
    ...group,
    description: group.description ?? '',
    aliases: [...group.aliases ?? []],
    include: [...group.include],
    exclude: [...group.exclude ?? []],
  }))),
  skillBindings: z.array(skillBindingSchema).default([]),
  maxResults: z.number().default(DEFAULT_MAX_RESULTS),
  activationGroupLimit: z.number().default(DEFAULT_ACTIVATION_GROUP_LIMIT),
  maxActiveGroups: z.number().default(DEFAULT_MAX_ACTIVE_GROUPS),
  maxActiveToolTokens: z.number().default(DEFAULT_MAX_ACTIVE_TOOL_TOKENS),
  retentionTurns: z.number().default(DEFAULT_RETENTION_TURNS),
  charactersPerToken: z.number().default(DEFAULT_CHARACTERS_PER_TOKEN),
  requireDiscovery: z.boolean().default(DEFAULT_REQUIRE_DISCOVERY),
  statusGrantsDiscovery: z.boolean().default(DEFAULT_STATUS_GRANTS_DISCOVERY),
  deferToolGuidance: z.boolean().default(DEFAULT_DEFER_TOOL_GUIDANCE),
  legacyResults: z.boolean().default(DEFAULT_LEGACY_RESULTS),
  maxResultCharacters: z.number().default(DEFAULT_MAX_RESULT_CHARACTERS),
  profile: z.string().default(DEFAULT_PROFILE),
  repeatDefinitions: z.string().default(DEFAULT_REPEAT_DEFINITIONS),
  capabilitySummaryCharacters: z.number().default(DEFAULT_CAPABILITY_SUMMARY_CHARACTERS),
  resultBudget: z.boolean().default(DEFAULT_RESULT_BUDGET),
  resultBudgetCharacters: z.number().default(DEFAULT_RESULT_BUDGET_CHARACTERS),
  familyDiscovery: z.string().default(DEFAULT_FAMILY_DISCOVERY),
  autoloadMaxTools: z.number().default(DEFAULT_AUTOLOAD_MAX_TOOLS),
}) as unknown as z<Config>

function nonEmpty(value: string, path: string): string {
  const trimmed = value.trim()
  if (trimmed === '') throw new Error(`${path} must not be empty`)
  return trimmed
}

function integer(value: number, path: string, minimum: number): number {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new Error(`${path} must be a safe integer greater than or equal to ${minimum}`)
  }
  return value
}

export function resolveConfig(config: Config = {}): ResolvedConfig {
  const mode = config.mode ?? DEFAULT_MODE
  if (mode !== 'stable-proxy' && mode !== 'dynamic') {
    throw new Error('mode must be either "stable-proxy" or "dynamic"')
  }
  const toolName = nonEmpty(config.toolName ?? DEFAULT_TOOL_NAME, 'toolName')
  const dispatchToolName = nonEmpty(
    config.dispatchToolName ?? DEFAULT_DISPATCH_TOOL_NAME,
    'dispatchToolName',
  )
  if (toolName === dispatchToolName) throw new Error('toolName and dispatchToolName must differ')
  const alwaysVisible = visiblePatterns(config)
    .map((pattern, index) => nonEmpty(pattern, `alwaysVisible[${index}]`))
  const groups = (config.groups ?? DEFAULT_GROUPS).map((group, index): ToolGroupConfig => {
    const description = group.description?.trim()
    return {
      id: nonEmpty(group.id, `groups[${index}].id`),
      ...(description === undefined || description === '' ? {} : { description }),
      aliases: (group.aliases ?? []).map((alias, aliasIndex) =>
        nonEmpty(alias, `groups[${index}].aliases[${aliasIndex}]`),
      ),
      include: group.include.map((pattern, patternIndex) =>
        nonEmpty(pattern, `groups[${index}].include[${patternIndex}]`),
      ),
      exclude: (group.exclude ?? []).map((pattern, patternIndex) =>
        nonEmpty(pattern, `groups[${index}].exclude[${patternIndex}]`),
      ),
    }
  })
  const groupIds = new Set<string>()
  for (const [index, group] of groups.entries()) {
    if (group.include.length === 0) throw new Error(`groups[${index}].include must not be empty`)
    if (groupIds.has(group.id)) throw new Error(`duplicate group id ${JSON.stringify(group.id)}`)
    groupIds.add(group.id)
  }
  const skillBindings = (config.skillBindings ?? DEFAULT_SKILL_BINDINGS).map((binding, index) => {
    const skill = nonEmpty(binding.skill, `skillBindings[${index}].skill`)
    if (binding.groups.length === 0) throw new Error(`skillBindings[${index}].groups must not be empty`)
    const boundGroups = binding.groups.map((group, groupIndex) =>
      nonEmpty(group, `skillBindings[${index}].groups[${groupIndex}]`),
    )
    for (const group of boundGroups) {
      if (!groupIds.has(group)) {
        throw new Error(`skill binding ${JSON.stringify(skill)} names unknown group ${JSON.stringify(group)}`)
      }
    }
    return { skill, groups: boundGroups }
  })
  const maxResults = integer(config.maxResults ?? DEFAULT_MAX_RESULTS, 'maxResults', 1)
  const activationGroupLimit = integer(
    config.activationGroupLimit ?? DEFAULT_ACTIVATION_GROUP_LIMIT,
    'activationGroupLimit',
    1,
  )
  const maxActiveGroups = integer(config.maxActiveGroups ?? DEFAULT_MAX_ACTIVE_GROUPS, 'maxActiveGroups', 1)
  if (activationGroupLimit > maxActiveGroups) {
    throw new Error('activationGroupLimit must not exceed maxActiveGroups')
  }
  return {
    mode,
    toolName,
    dispatchToolName,
    alwaysVisible,
    groups,
    skillBindings,
    maxResults,
    activationGroupLimit,
    maxActiveGroups,
    maxActiveToolTokens: integer(
      config.maxActiveToolTokens ?? DEFAULT_MAX_ACTIVE_TOOL_TOKENS,
      'maxActiveToolTokens',
      1,
    ),
    retentionTurns: integer(config.retentionTurns ?? DEFAULT_RETENTION_TURNS, 'retentionTurns', 0),
    charactersPerToken: integer(
      config.charactersPerToken ?? DEFAULT_CHARACTERS_PER_TOKEN,
      'charactersPerToken',
      1,
    ),
    requireDiscovery: config.requireDiscovery ?? DEFAULT_REQUIRE_DISCOVERY,
    statusGrantsDiscovery: config.statusGrantsDiscovery ?? DEFAULT_STATUS_GRANTS_DISCOVERY,
    deferToolGuidance: config.deferToolGuidance ?? DEFAULT_DEFER_TOOL_GUIDANCE,
    legacyResults: config.legacyResults ?? DEFAULT_LEGACY_RESULTS,
    maxResultCharacters: integer(
      config.maxResultCharacters ?? DEFAULT_MAX_RESULT_CHARACTERS,
      'maxResultCharacters',
      1,
    ),
    profile: resolveProfile(config.profile),
    repeatDefinitions: resolveRepeat(config.repeatDefinitions),
    capabilitySummaryCharacters: integer(
      config.capabilitySummaryCharacters ?? DEFAULT_CAPABILITY_SUMMARY_CHARACTERS,
      'capabilitySummaryCharacters',
      1,
    ),
    resultBudget: config.resultBudget ?? DEFAULT_RESULT_BUDGET,
    resultBudgetCharacters: integer(
      config.resultBudgetCharacters ?? DEFAULT_RESULT_BUDGET_CHARACTERS,
      'resultBudgetCharacters',
      1,
    ),
    familyDiscovery: resolveFamilyDiscovery(config.familyDiscovery),
    autoloadMaxTools: integer(
      config.autoloadMaxTools ?? DEFAULT_AUTOLOAD_MAX_TOOLS,
      'autoloadMaxTools',
      0,
    ),
  }
}

function resolveProfile(value: string | undefined): SurfaceProfile {
  const profile = value ?? DEFAULT_PROFILE
  if (profile !== 'default' && profile !== 'coding' && profile !== 'auto') {
    throw new Error('profile must be "default", "coding", or "auto"')
  }
  return profile
}

function resolveRepeat(value: string | undefined): RepeatDefinitions {
  const repeat = value ?? DEFAULT_REPEAT_DEFINITIONS
  if (repeat !== 'compact' && repeat !== 'full') {
    throw new Error('repeatDefinitions must be either "compact" or "full"')
  }
  return repeat
}

function resolveFamilyDiscovery(value: string | undefined): FamilyDiscovery {
  const discovery = value ?? DEFAULT_FAMILY_DISCOVERY
  if (discovery !== 'family' && discovery !== 'matched') {
    throw new Error('familyDiscovery must be either "family" or "matched"')
  }
  return discovery
}

/** Read a live config reference, or the plain value a caller supplied. */
function liveValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value
  const getter = Reflect.get(value, 'get')
  return typeof getter === 'function' ? Reflect.apply(getter, value, []) : value
}

function uniquePatterns(patterns: readonly string[]): readonly string[] {
  return [...new Set(patterns)]
}

function surfacePatterns(explicit: readonly string[] | undefined, profile: SurfaceProfile): readonly string[] {
  if (profile !== 'coding') return uniquePatterns(explicit ?? [...DEFAULT_ALWAYS_VISIBLE])
  // A schema default fills alwaysVisible before apply. Treat that default as
  // "not customized" so the coding profile can add registered terminal tools.
  // Any other list is an explicit user surface and wins.
  if (explicit === undefined || samePatterns(explicit, DEFAULT_ALWAYS_VISIBLE)) {
    return uniquePatterns([...DEFAULT_ALWAYS_VISIBLE, ...CODING_PROFILE_PATTERNS])
  }
  return uniquePatterns(explicit)
}

function visiblePatterns(config: Config): readonly string[] {
  return surfacePatterns(
    liveValue(config.alwaysVisible) as readonly string[] | undefined,
    resolveProfile(config.profile),
  )
}

interface AgentState {
  readonly agent: Agent
  readonly progressive: ProgressiveState
  readonly discovered: Set<string>
  /** A status call listed the full catalog; grants dispatch only when configured. */
  catalogListed: boolean
  restriction: (() => void) | undefined
  restrictableNames: Set<string>
  eagerNames: Set<string>
  stableNames: Set<string> | undefined
  /** `alwaysVisible` the cached stable surface was derived from. */
  patterns: readonly string[]
  catalogDirty: boolean
  restored: boolean
  readonly guidance: Map<string, string>
  readonly skillGranted: Set<string>
  /** Per-agent nonce mixed into definition fingerprints; never rendered alone. */
  readonly markerSalt: string
  capabilityText: string | undefined
}

interface LoggedCall {
  readonly name: string
  readonly arguments: unknown
  readonly turn: number
}

interface ToolSdkSchema extends ToolSchemaView {
  readonly output: JsonSchemaNode
}

interface SdkRenderers {
  readonly renderToolsSdk: (schemas: readonly ToolSdkSchema[]) => string
  readonly renderToolsSdkPy: (schemas: readonly ToolSdkSchema[]) => string
}

// 0.2.1-rc.3 moved the SDK renderers out of dsh-tools into the PTC executor
// package, which a native-tool profile does not mount. Resolve lazily so the
// plugin still loads without it and simply leaves the SDK section untouched.
let sdkRenderers: SdkRenderers | undefined

function sdkRenderersOf(): SdkRenderers | undefined {
  if (sdkRenderers !== undefined) return sdkRenderers
  try {
    const load = createRequire(import.meta.url)
    const loaded = load('@deepseek-ai/dsh-tool-executor-ptc') as Partial<SdkRenderers>
    if (typeof loaded.renderToolsSdk !== 'function' || typeof loaded.renderToolsSdkPy !== 'function') return undefined
    sdkRenderers = { renderToolsSdk: loaded.renderToolsSdk, renderToolsSdkPy: loaded.renderToolsSdkPy }
    return sdkRenderers
  } catch {
    return undefined
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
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

function parseSnapshot(value: unknown): StateSnapshot | undefined {
  if (!isRecord(value) || !Array.isArray(value.activeGroups)) return undefined
  const activeGroups: ActiveGroupState[] = []
  for (const candidate of value.activeGroups) {
    const parsed = parseActiveGroup(candidate)
    if (parsed === undefined) return undefined
    activeGroups.push(parsed)
  }
  return { activeGroups }
}

function snapshotFromSearchValue(value: unknown): StateSnapshot | undefined {
  if (!isRecord(value) || value.protocol !== 'dsh-progressive-tools/v1') return undefined
  return parseSnapshot(value.state)
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.every(item => typeof item === 'string')) return undefined
  return value as string[]
}

function discoveredFromSearchValue(value: unknown): string[] | undefined {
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

function statusFromSearchValue(value: unknown): boolean {
  return isRecord(value)
    && (value.protocol === 'dsh-progressive-tools/v2' || value.protocol === SEARCH_PROTOCOL_V3)
    && value.action === 'status'
}

function textContentValue(content: unknown): unknown {
  if (!Array.isArray(content)) return undefined
  const first = content[0]
  return isRecord(first) && first.type === 'text' ? parseJson(first.text) : undefined
}

function nestedDispatch(event: unknown): {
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

function toolResultContent(message: unknown): { callId: string; isError: boolean; value: unknown } | undefined {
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
function seenDefinitionIds(agent: Agent): Set<string> {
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

function skillNameFromArguments(value: unknown): string | undefined {
  const parsed = parseJson(value)
  if (!isRecord(parsed)) return undefined
  if (typeof parsed.name === 'string') return parsed.name
  if (typeof parsed.skill === 'string') return parsed.skill
  return undefined
}

function eventTurn(event: unknown): number {
  if (!isRecord(event) || !isRecord(event.data) || !Number.isSafeInteger(event.data.turn)) return 0
  return event.data.turn as number
}

function cloneSchemas(
  value: readonly { name: string; description: string; parameters: Record<string, unknown> }[],
): ToolSchemaView[] {
  return value.map(schema => ({
    name: schema.name,
    description: schema.description,
    parameters: schema.parameters,
  }))
}

function legacyStateMeta(value: SearchResultValue): JsonValue {
  return {
    protocol: value.protocol,
    state: value.state as unknown as JsonValue,
  }
}

function proxyStateMeta(value: ProxySearchResultValue): JsonValue {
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

const legacySearchResultSchema = {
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

const proxyResultSchema = {
  type: 'object',
  additionalProperties: true,
} as const

function legacyResultFromExecution(result: Readonly<ToolExecutionResult>): SearchResultValue | undefined {
  if (result.isError || !isRecord(result.value) || result.value.protocol !== 'dsh-progressive-tools/v1') {
    return undefined
  }
  const snapshot = parseSnapshot(result.value.state)
  if (snapshot === undefined) return undefined
  return result.value as unknown as SearchResultValue
}

function proxyContent(value: unknown): ContentBlock[] {
  if (!isRecord(value) || !Array.isArray(value.content)) {
    return [{ type: 'text', text: JSON.stringify(value) }]
  }
  return value.content as ContentBlock[]
}

function deferredToolForSection(sectionName: string, deferredNames: ReadonlySet<string>): string | undefined {
  if (!exactGuidanceForDeferredTool(sectionName, deferredNames)) return undefined
  const suffix = sectionName.slice('tool:'.length)
  for (const name of deferredNames) {
    if (suffix === name || suffix.startsWith(`${name}:`)) return name
  }
  return undefined
}

function exactGuidanceForDeferredTool(sectionName: string, deferredNames: ReadonlySet<string>): boolean {
  if (!sectionName.startsWith('tool:') || sectionName === 'tools:sdk' || sectionName === 'tools:code-only') {
    return false
  }
  const suffix = sectionName.slice('tool:'.length)
  for (const name of deferredNames) {
    if (suffix === name || suffix.startsWith(`${name}:`)) return true
  }
  return false
}

export function apply(ctx: Context, input: Config): void {
  let config = resolveConfig(input)
  // `alwaysVisible` is volatile: the config editor commits a new value into the
  // running fiber instead of restarting the plugin. Resolve it on read so the
  // next step, the management page, and autoload all see the same surface.
  const readPatterns = (): readonly string[] => {
    const raw = input === undefined
      ? undefined
      : liveValue(Reflect.get(input as object, 'alwaysVisible'))
    const explicit = Array.isArray(raw) ? raw as readonly string[] : undefined
    return surfacePatterns(explicit, config.profile)
      .map((pattern, index) => nonEmpty(pattern, `alwaysVisible[${index}]`))
  }
  const refreshPatterns = (): void => {
    const next = readPatterns()
    if (samePatterns(next, config.alwaysVisible)) return
    config = { ...config, alwaysVisible: next }
  }
  const currentConfig = (): ResolvedConfig => {
    // A page read must not mutate the config a live assembly is using: report a
    // detached view, and let the next step's prepare apply the change.
    const next = readPatterns()
    return samePatterns(next, config.alwaysVisible) ? config : { ...config, alwaysVisible: next }
  }
  const states = new WeakMap<Agent, AgentState>()
  const liveStates = new Set<AgentState>()
  const skillBindings = new Map(config.skillBindings.map(binding => [binding.skill, binding.groups] as const))
  const authorizedProxyParents = new Set<ToolExecutionToken>()
  // Dispatch runs a deferred tool through the same ordered policy pipeline a
  // direct call uses. The registry fallback keeps catalog tools resolvable even
  // when the stable surface restricts them away from the model's view.
  const globalTool = (name: string) =>
    ctx.tools.definitions(undefined).find(definition => definition.name === name)
  // A preset mounts most tool plugins in an ancestor scope of the agent, and
  // the stable restriction hides deferred tools from the agent's own view, so
  // a dispatch must also consult the agent's scope chain.
  const ancestorTool = (name: string, scope: object | undefined) => {
    if (scope === undefined) return undefined
    for (const ancestor of scopeChainOf(scope).slice(1)) {
      const definition = ctx.tools.get(name, ancestor)
      if (definition !== undefined) return definition
    }
    return undefined
  }
  // The canonical envelope is {tool, arguments}. A call wrapped as
  // {tool: <dispatcher>, arguments: {tool, arguments}} is unwrapped instead of
  // dispatching the dispatcher itself; its inner envelope may still use the
  // legacy `name` key, which the schema never validates.
  const dispatchTarget = (args: unknown, dispatchToolName: string): { tool: string; arguments: Record<string, unknown> } => {
    const record = isRecord(args) ? args : {}
    let tool = typeof record.tool === 'string' ? record.tool : undefined
    let toolArguments = record.arguments
    if (tool === dispatchToolName && isRecord(toolArguments)) {
      const inner = toolArguments
      const innerTool = typeof inner.tool === 'string' ? inner.tool : typeof inner.name === 'string' ? inner.name : undefined
      if (innerTool !== undefined) {
        tool = innerTool
        toolArguments = inner.arguments
      }
    }
    if (tool === undefined) {
      throw new Error(`${dispatchToolName} needs "tool": the exact target name from discovery (at the top level, not inside "arguments")`)
    }
    if (toolArguments === undefined) return { tool, arguments: {} }
    if (!isRecord(toolArguments)) {
      throw new Error(`${dispatchToolName} needs "arguments": an object of parameters for ${JSON.stringify(tool)}`)
    }
    return { tool, arguments: toolArguments }
  }
  const dispatchedName = (args: unknown): string => {
    try {
      return dispatchTarget(args, config.dispatchToolName).tool
    } catch {
      return ''
    }
  }
  const pipeline = new ToolExecutionPipeline(ctx, {
    get: (name, scope, toolSet) =>
      ctx.tools.executable(name, scope, toolSet) ?? ancestorTool(name, scope) ?? globalTool(name),
  })
  let restrictionMutationDepth = 0

  const mutateRestriction = <T>(operation: () => T): T => {
    restrictionMutationDepth += 1
    try {
      return operation()
    } finally {
      restrictionMutationDepth -= 1
    }
  }

  // Tools registered in the agent's own scope cannot be restricted away, so
  // they are always directly callable and must never enter the deferred catalog.
  const ownScopedNames = (agent: Agent): Set<string> => {
    const scoped = (agent as { ctx?: Context }).ctx
    if (scoped === undefined) return new Set()
    const hideInherited = mutateRestriction(() => scoped.tools.restrict({ allow: [] }))
    try {
      return new Set(scoped.tools.schemas(agent).map(schema => schema.name))
    } finally {
      mutateRestriction(hideInherited)
    }
  }

  provideCatalogRemote(ctx, currentConfig, ownScopedNames)

  const disposeRestriction = (state: AgentState): void => {
    const dispose = state.restriction
    state.restriction = undefined
    if (dispose !== undefined) mutateRestriction(dispose)
  }

  const latestTurn = (agent: Agent): number => agent.session.snapshotEvents().reduce(
    (maximum, event) => Math.max(maximum, eventTurn(event)),
    0,
  )

  const ensureState = (agent: Agent): AgentState => {
    const existing = states.get(agent)
    if (existing !== undefined) return existing
    const created: AgentState = {
      agent,
      progressive: createProgressiveState(buildCatalog([], config.groups, config.charactersPerToken), latestTurn(agent)),
      discovered: new Set(),
      catalogListed: false,
      restriction: undefined,
      restrictableNames: new Set(),
      eagerNames: new Set(),
      stableNames: undefined,
      patterns: [...config.alwaysVisible],
      catalogDirty: true,
      restored: false,
      guidance: new Map(),
      skillGranted: new Set(),
      markerSalt: randomBytes(6).toString('hex'),
      capabilityText: undefined,
    }
    states.set(agent, created)
    liveStates.add(created)
    return created
  }

  const discoverGroups = (state: AgentState, groups: readonly string[]): void => {
    for (const groupId of groups) {
      const group = state.progressive.catalog.groups.get(groupId)
      if (group === undefined) continue
      for (const tool of group.tools) state.discovered.add(tool.name)
    }
  }

  const applySkillBinding = (state: AgentState, argumentsValue: unknown, turn: number): void => {
    const skillName = skillNameFromArguments(argumentsValue)
    if (skillName === undefined) return
    const groups = skillBindings.get(skillName)
    if (groups === undefined) return
    if (config.mode === 'stable-proxy') {
      discoverGroups(state, groups)
      for (const groupId of groups) {
        const group = state.progressive.catalog.groups.get(groupId)
        if (group === undefined) continue
        for (const tool of group.tools) state.skillGranted.add(tool.name)
      }
    } else activateGroups(state.progressive, groups, turn, config)
  }

  const restoreFromEvents = (state: AgentState): void => {
    const calls = new Map<string, LoggedCall>()
    for (const event of state.agent.session.snapshotEvents()) {
      state.progressive.currentTurn = Math.max(state.progressive.currentTurn, eventTurn(event))
      if (event.type === 'tool/call') {
        calls.set(String(event.data.callId), {
          name: event.data.name,
          arguments: event.data.arguments,
          turn: event.data.turn,
        })
        continue
      }
      if (event.type === 'tool/result') {
        const result = toolResultContent(event.data.message)
        if (result === undefined || result.isError) continue
        const call = calls.get(result.callId)
        if (call === undefined) continue
        if (call.name === config.toolName) {
          if (config.mode === 'stable-proxy') {
            const meta = isRecord(event.data.meta) ? event.data.meta : undefined
            const fromMeta = meta === undefined ? undefined : discoveredFromSearchValue(meta)
            for (const name of fromMeta ?? discoveredFromSearchValue(result.value) ?? []) {
              state.discovered.add(name)
            }
            if (statusFromSearchValue(meta) || statusFromSearchValue(result.value)) {
              state.catalogListed = true
            }
          } else {
            const snapshot = isRecord(event.data.meta)
              ? snapshotFromSearchValue({ protocol: event.data.meta.protocol, state: event.data.meta.state })
              : undefined
            const fallback = snapshotFromSearchValue(result.value)
            if (snapshot !== undefined || fallback !== undefined) {
              restoreSnapshot(state.progressive, snapshot ?? fallback!)
            }
          }
        } else if (call.name === 'skill') {
          applySkillBinding(state, call.arguments, call.turn)
        } else if (config.mode === 'dynamic') {
          touchTool(state.progressive, call.name, call.turn)
        }
        continue
      }
      const nested = nestedDispatch(event)
      if (nested === undefined) continue
      if (nested.name === config.toolName) {
        // Nested dispatches carry the presentation meta, not the canonical
        // value, so the compact plain-text render cannot be parsed back.
        const meta = isRecord(nested.meta) ? nested.meta : undefined
        const value = textContentValue(nested.content)
        if (config.mode === 'stable-proxy') {
          const fromMeta = meta === undefined ? undefined : discoveredFromSearchValue(meta)
          for (const name of fromMeta ?? discoveredFromSearchValue(value) ?? []) state.discovered.add(name)
          if (statusFromSearchValue(meta) || statusFromSearchValue(value)) state.catalogListed = true
        } else {
          const snapshot = meta === undefined ? undefined : snapshotFromSearchValue({ protocol: meta.protocol, state: meta.state })
          const fallback = snapshotFromSearchValue(value)
          if (snapshot !== undefined || fallback !== undefined) restoreSnapshot(state.progressive, snapshot ?? fallback!)
        }
      } else if (nested.name === 'skill') {
        applySkillBinding(state, nested.arguments, eventTurn(event))
      } else if (config.mode === 'dynamic') {
        touchTool(state.progressive, nested.name, eventTurn(event))
      }
    }
  }

  const rebuildStableCatalog = (state: AgentState): void => {
    // The stable restriction hides deferred tools from the agent's own view, so
    // a rebuild under it would observe only the surface and empty the catalog.
    // Lift it first; prepareStableState reinstalls it after the rebuild.
    disposeRestriction(state)
    const ownNames = ownScopedNames(state.agent)
    const schemas = cloneSchemas(state.agent.ctx.tools.schemas(state.agent))
    if (state.stableNames === undefined) {
      state.stableNames = stableSurfaceNames(schemas, config)
      state.patterns = [...config.alwaysVisible]
    }
    for (const name of ownNames) {
      if (name !== 'run_code') state.stableNames.add(name)
    }
    const managed = schemas.filter(schema =>
      schema.name !== 'run_code' && !state.stableNames!.has(schema.name),
    )
    state.progressive.catalog = buildCatalog(managed, config.groups, config.charactersPerToken)
    // Discovered names deliberately survive registry refreshes (for example a
    // provider reconnect); dispatch validates catalog membership at call time.
    if (!state.restored) {
      restoreFromEvents(state)
      state.restored = true
    }
    state.catalogDirty = false
  }

  const rebuildDynamicCatalog = (state: AgentState): void => {
    const previous = snapshotState(state.progressive)
    disposeRestriction(state)
    const ownNames = ownScopedNames(state.agent)
    const unrestricted = cloneSchemas(state.agent.ctx.tools.schemas(state.agent))
    const restrictable = unrestricted.filter(schema => !ownNames.has(schema.name))
    const eagerNames = new Set(restrictable
      .filter(schema => schema.name === config.toolName || matchesToolName(schema.name, config.alwaysVisible))
      .map(schema => schema.name))
    const managed = restrictable.filter(schema => !eagerNames.has(schema.name))
    state.progressive.catalog = buildCatalog(managed, config.groups, config.charactersPerToken)
    state.restrictableNames = new Set(restrictable.map(schema => schema.name))
    state.eagerNames = eagerNames
    if (state.restored) restoreSnapshot(state.progressive, previous)
    else {
      restoreFromEvents(state)
      state.restored = true
    }
    state.catalogDirty = false
  }

  const installDynamicRestriction = (state: AgentState): void => {
    disposeRestriction(state)
    const allow = new Set(state.eagerNames)
    for (const groupId of state.progressive.active.keys()) {
      const group = state.progressive.catalog.groups.get(groupId)
      if (group === undefined) continue
      for (const tool of group.tools) {
        if (state.restrictableNames.has(tool.name)) allow.add(tool.name)
      }
    }
    state.restriction = mutateRestriction(() => state.agent.ctx.tools.restrict({ allow: [...allow].sort() }))
  }

  const installStableRestriction = (state: AgentState): void => {
    disposeRestriction(state)
    const desired = state.stableNames
    if (desired === undefined) return
    const ownNames = ownScopedNames(state.agent)
    const unrestricted = state.agent.ctx.tools.schemas(state.agent).map(schema => schema.name)
    const allow = unrestricted
      .filter(name => name !== 'run_code' && !ownNames.has(name) && desired.has(name))
      .sort()
    if (allow.length === 0) return
    state.restriction = mutateRestriction(() => state.agent.ctx.tools.restrict({ allow }))
  }

  const prepareStableState = (agent: Agent): AgentState => {
    refreshPatterns()
    const state = ensureState(agent)
    if (!samePatterns(state.patterns, config.alwaysVisible)) {
      state.patterns = [...config.alwaysVisible]
      state.stableNames = undefined
      // The catalog membership changed, so the frozen capability summary is stale.
      state.capabilityText = undefined
      state.catalogDirty = true
    }
    const rebuilt = state.catalogDirty
    if (rebuilt) rebuildStableCatalog(state)
    if (rebuilt || state.restriction === undefined) installStableRestriction(state)
    return state
  }

  const prepareDynamicState = (agent: Agent, turn: number): AgentState => {
    refreshPatterns()
    const state = ensureState(agent)
    if (!samePatterns(state.patterns, config.alwaysVisible)) {
      state.patterns = [...config.alwaysVisible]
      state.catalogDirty = true
    }
    state.progressive.currentTurn = Math.max(state.progressive.currentTurn, turn)
    if (state.catalogDirty) rebuildDynamicCatalog(state)
    expireGroups(state.progressive, state.progressive.currentTurn, config)
    installDynamicRestriction(state)
    return state
  }

  const clampLimit = (requested: number | undefined): number => {
    if (requested === undefined) return config.maxResults
    return Math.min(Math.max(requested, 1), config.maxResults)
  }

  const pendingCumulative = new Map<string, { names: readonly string[]; omittedDefinitionTokens: number }>()
  const dispatchContent = new Map<ToolExecutionToken, ContentBlock[]>()

  const searchPresentationMeta = (value: unknown): JsonValue => {
    if (isRecord(value) && value.protocol === SEARCH_PROTOCOL_V3) {
      const resume = typeof value.resume === 'string' ? value.resume : ''
      const pending = pendingCumulative.get(resume)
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

  const currentSearchResult = (
    state: AgentState,
    callId: string,
    action: 'search' | 'status',
    query: string,
    matches: readonly DeferredToolMatch[],
    reload: boolean,
  ): Record<string, unknown> => {
    const resume = String(callId)
    if (action === 'status') {
      pendingCumulative.set(resume, {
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
    pendingCumulative.set(resume, {
      names: [...cumulative].sort(),
      omittedDefinitionTokens: state.progressive.catalog.totalEstimatedTokens,
    })
    return { ...projected.result, resume }
  }

  const deferredGroupSummaries = (state: AgentState): DeferredGroupSummary[] =>
    [...state.progressive.catalog.groups.values()]
      .map(group => ({
        id: group.id,
        description: group.description.slice(0, 180),
        tools: group.tools.map(tool => tool.name),
      }))
      .sort((left, right) => left.id.localeCompare(right.id))

  const stableSearchResult = (
    state: AgentState,
    action: 'search' | 'status',
    query: string,
    matches: readonly DeferredToolMatch[],
  ): ProxySearchResultValue => {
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

  if (config.mode === 'stable-proxy') {
    ctx.tools.register(defineTool({
      name: config.toolName,
      description: `Search deferred tools by task-oriented capability when the visible tools cannot do the work. Do not search merely to confirm a guessed name.`,
      parameters: {
        query: {
          type: 'string',
          description: 'Task-oriented capability query. Include the object, action, or service involved.',
        },
        action: {
          type: 'string',
          enum: ['search', 'status'],
          description: `Search definitions, or use status to list every deferred family and its member names. Defaults to search.${config.statusGrantsDiscovery ? ' Status also makes every listed name dispatchable.' : ' Browsing does not grant dispatch; search a listed name to load it.'}`,
        },
        max_results: {
          type: 'integer',
          description: `Maximum exact tool definitions to return; values are clamped between 1 and ${config.maxResults}.`,
        },
        reload: {
          type: 'boolean',
          description: 'Return full parameter schemas even when the same definition is already in the conversation.',
        },
      },
      output: {
        schema: proxyResultSchema,
        render: (args, value) => {
          if (config.legacyResults) {
            // Legacy envelopes stay verbatim; only the cumulative discovery
            // list and resume handle are dropped from the rendered copy.
            const rendered = { ...(value as Record<string, unknown>) }
            delete rendered.allDiscoveredTools
            delete rendered.resume
            return [{ type: 'text', text: JSON.stringify(rendered) }]
          }
          return [{ type: 'text', text: renderSearchText(value, { full: args.reload === true }) }]
        },
        presentationMeta: (_args, value) => searchPresentationMeta(value),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        if (exec.agent === undefined) throw new Error(`${config.toolName} requires an agent-scoped execution`)
        const state = prepareStableState(exec.agent)
        const action = args.action ?? 'search'
        const query = args.query?.trim() ?? ''
        if (action === 'search' && query === '') throw new Error('query is required when action is search')
        const matches = action === 'search'
          ? searchTools(state.progressive.catalog, query, clampLimit(args.max_results))
          : []
        if (config.legacyResults) {
          return stableSearchResult(
            state,
            action,
            action === 'search' ? query : '',
            matches,
          ) as unknown as InferValue<typeof proxyResultSchema>
        }
        return currentSearchResult(state, exec.callId, action, query, matches, args.reload === true) as unknown as InferValue<typeof proxyResultSchema>
      },
    }))

    ctx.tools.register(defineTool({
      name: config.dispatchToolName,
      description: `Execute one deferred tool after ${config.toolName} discovery exposed its name: an exact match, a family member, a Skill binding, or a status listing that grants dispatch. The target name goes in the top-level "tool" field and the target's parameters go in "arguments", for example {"tool":"browser_open","arguments":{"url":"https://example.com"}}. Omit "arguments" when the target takes no parameters. A program receives { protocol, tool, value }; value is the target canonical value and does not repeat rendered content.`,
      parameters: {
        tool: {
          type: 'string',
          required: true,
          description: `Exact target name exposed by discovery, at the top level of this call (not inside "arguments").`,
        },
        arguments: {
          type: 'object',
          additionalProperties: true,
          description: `Arguments object for that tool; omit it when the tool takes no parameters. Add a "name" property here only when the target tool declares one.`,
        },
      },
      output: {
        schema: proxyResultSchema,
        render: (_args, value) => proxyContent(value),
        presentationMeta: (args) => ({
          protocol: 'dsh-progressive-tools/dispatch-v1',
          tool: dispatchedName(args),
        }),
      },
      // Parallel scheduling follows the real tool's own classifier so deferred
      // tools keep the concurrency they declare; unknown targets stay exclusive.
      finalizeContent(exec, result) {
        const stored = dispatchContent.get(exec.token)
        dispatchContent.delete(exec.token)
        if (result.isError || stored === undefined) return undefined
        // Nested calls keep the target rendering. The outer run_code result
        // carries the separate model-text budget, so the body is not compressed twice.
        if (!config.resultBudget || exec.parent !== undefined || exec.agent === undefined) return [...stored]
        let toolName = config.dispatchToolName
        try {
          toolName = dispatchTarget(exec.arguments, config.dispatchToolName).tool
        } catch {
          // Malformed arguments already failed before content finalization.
        }
        return budgetDispatchContent(String(exec.agent.id), toolName, stored, config.resultBudgetCharacters)
      },
      isConcurrencySafe(args) {
        let target
        try {
          target = dispatchTarget(args, config.dispatchToolName)
        } catch {
          return false
        }
        const definition = ctx.tools.get(target.tool)
        if (definition?.isConcurrencySafe === undefined) return false
        try {
          return definition.isConcurrencySafe(target.arguments) === true
        } catch {
          return false
        }
      },
      async execute(args, exec) {
        if (exec.agent === undefined) throw new Error(`${config.dispatchToolName} requires an agent-scoped execution`)
        const target = dispatchTarget(args, config.dispatchToolName)
        const state = prepareStableState(exec.agent)
        if (!state.progressive.catalog.tools.has(target.tool)) {
          if (state.stableNames?.has(target.tool)) {
            throw new Error(`tool ${JSON.stringify(target.tool)} is already visible and should be called directly`)
          }
          throw new Error(`tool ${JSON.stringify(target.tool)} is not in the deferred catalog`)
        }
        if (config.requireDiscovery
          && !state.discovered.has(target.tool)
          && !(config.statusGrantsDiscovery && state.catalogListed)) {
          throw new Error(`tool ${JSON.stringify(target.tool)} has not been discovered; call ${config.toolName} with the exact name ${JSON.stringify(target.tool)} as the query to load its schema, then dispatch`)
        }
        // The stable surface restricts deferred tools away from the agent view,
        // so resolve through the registry the whole composition shares.
        const definition = exec.agent.ctx.tools.get(target.tool, exec.agent)
          ?? ancestorTool(target.tool, exec.agent)
          ?? globalTool(target.tool)
        if (definition === undefined) throw new Error(`tool ${JSON.stringify(target.tool)} is no longer registered`)

        authorizedProxyParents.add(exec.token)
        try {
          const prepared = await pipeline.prepare({
            signal: exec.signal,
            callId: ToolCallId(`${String(exec.callId)}:dispatch`),
            rootCallId: exec.rootCallId,
            parent: exec.token,
            name: target.tool,
            arguments: target.arguments,
            agent: exec.agent,
            ...exec.toolSet === undefined ? {} : { toolSet: exec.toolSet },
          })
          const nested = prepared.kind === 'dispatch'
            ? await pipeline.complete(prepared.exec, await pipeline.dispatch(prepared.exec))
            : await pipeline.complete(prepared.exec, prepared)
          for (const context of nested.additionalContexts ?? []) exec.deferContext(context)
          if (nested.concludesTurn === true) exec.concludeTurn()
          if (nested.isError) {
            // A HarnessError keeps the real tool's routable failure identity
            // instead of collapsing it into an unstructured message.
            const failure = new HarnessError(
              `${target.tool}: ${nested.error.message}`,
              nested.error.info?.code ?? 'DISPATCH_TARGET_ERROR',
            )
            if (nested.error.info !== undefined) failure.name = nested.error.info.name
            throw failure
          }
          if (config.legacyResults) {
            return {
              protocol: DISPATCH_PROTOCOL_V1,
              tool: target.tool,
              value: nested.value,
              content: nested.content as unknown as JsonValue,
            } as InferValue<typeof proxyResultSchema>
          }
          dispatchContent.set(exec.token, [...nested.content])
          return {
            protocol: DISPATCH_PROTOCOL_V2,
            tool: target.tool,
            value: nested.value,
          } as InferValue<typeof proxyResultSchema>
        } finally {
          authorizedProxyParents.delete(exec.token)
        }
      },
    }))

    if (config.resultBudget) {
      ctx.tools.register(defineTool({
        name: 'tool_result_read',
        description: 'Read the original text of a budgeted tool result by its ref. Use range or keyword search before asking for the full text.',
        parameters: {
          ref: { type: 'string', required: true, description: 'Reference from a budgeted tool result.' },
          mode: { type: 'string', enum: ['full', 'range', 'search'], description: 'Defaults to range.' },
          start: { type: 'integer', description: 'Inclusive character start for range.' },
          end: { type: 'integer', description: 'Exclusive character end for range.' },
          keyword: { type: 'string', description: 'Substring for search mode.' },
        },
        output: {
          schema: proxyResultSchema,
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        async execute(args, exec) {
          if (exec.agent === undefined) throw new Error('tool_result_read requires an agent-scoped execution')
          const mode = args.mode === 'full' || args.mode === 'search' ? args.mode : 'range'
          const read = readStoredResult(String(exec.agent.id), args.ref, {
            mode,
            ...(args.start === undefined ? {} : { start: args.start }),
            ...(args.end === undefined ? {} : { end: args.end }),
            ...(args.keyword === undefined ? {} : { keyword: args.keyword }),
          })
          if (!read.ok) throw new Error(read.message)
          return { protocol: 'dsh-progressive-tools/result-read-v1', text: read.text }
        },
      }))
    }

    const skillFamilies = config.skillBindings.map(binding => `${binding.skill}: ${binding.groups.join(', ')}`).join('; ')
    ctx.systemPrompt.section({
      name: 'dsh-progressive-tools:discovery',
      order: 140,
      text: `Only the common tools are listed initially. When the task needs another capability, call ${config.toolName} with a task-oriented query; then call ${config.dispatchToolName} with the exact name in its "tool" field and schema-valid arguments. ${config.familyDiscovery === 'family' ? 'One search also exposes the whole family: dispatch a listed sibling directly; when its schema is not in the result, search its exact name first. ' : ''}Tool names mentioned elsewhere in this prompt, in a Skill, or in an error message must be discovered the same way before dispatch; do not search a name you invented just to confirm it exists. Use action "status" to browse the complete deferred catalog. Search before declaring a needed capability class unavailable. A program result from ${config.dispatchToolName} is { protocol, tool, value }; value is the target canonical value. Skill bindings supply the call contract for their families${skillFamilies === '' ? ' (none configured)' : `: ${skillFamilies}`}.`,
    })

    ctx.tools.guard((execution) => {
      const agent = execution.agent
      if (agent === undefined) return undefined
      // Prepare lazily so calls arriving before the first assembly or
      // agent/created event are still classified against the deferred catalog.
      const state = prepareStableState(agent)
      if (execution.parent !== undefined && authorizedProxyParents.has(execution.parent)) {
        authorizedProxyParents.add(execution.token)
        return undefined
      }
      if (execution.name === 'run_code' || state.stableNames?.has(execution.name)) return undefined
      if (!state.progressive.catalog.tools.has(execution.name)) return undefined
      return `tool ${JSON.stringify(execution.name)} is deferred; use ${config.toolName} and ${config.dispatchToolName}`
    })
  } else {
    ctx.tools.register(defineTool({
      name: config.toolName,
      description: 'Search the hidden tool catalog and activate only the relevant tool families. Use status to inspect active families or reset to release them.',
      parameters: {
        query: {
          type: 'string',
          description: 'Capability to find. Required for search; use task-oriented words.',
        },
        action: {
          type: 'string',
          enum: ['search', 'status', 'reset'],
          description: 'Search activates matching families; status inspects; reset releases them.',
        },
        max_results: {
          type: 'integer',
          description: `Maximum matches to return; values are clamped between 1 and ${config.maxResults}.`,
        },
      },
      output: {
        schema: legacySearchResultSchema,
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        presentationMeta: (_args, value) => legacyStateMeta(value as unknown as SearchResultValue),
      },
      async execute(args, exec) {
        if (exec.agent === undefined) throw new Error(`${config.toolName} requires an agent-scoped execution`)
        const state = prepareDynamicState(exec.agent, latestTurn(exec.agent))
        const action = args.action ?? 'search'
        const query = args.query?.trim() ?? ''
        if (action === 'search' && query === '') throw new Error('query is required when action is search')
        return proposeSearch(
          state.progressive,
          action,
          query,
          clampLimit(args.max_results),
          config,
        ) as InferValue<typeof legacySearchResultSchema>
      },
    }))
  }

  const shapeSdkSection = (state: AgentState, visibleNames: ReadonlySet<string>, text: string): string => {
    const schemas: ToolSdkSchema[] = []
    for (const name of [...visibleNames].sort()) {
      if (name === 'run_code') continue
      const definition = state.agent.ctx.tools.get(name, state.agent)
      if (definition === undefined) continue
      schemas.push({
        name: definition.name,
        description: definition.description,
        parameters: definition.parameters,
        output: definition.output.schema,
      })
    }
    const renderers = sdkRenderersOf()
    if (renderers === undefined) return text
    return text.includes('```python') ? renderers.renderToolsSdkPy(schemas) : renderers.renderToolsSdk(schemas)
  }

  ctx.on('system-prompt/assemble', async (assembly, context, next) => {
    const resolved = await next()
    const agent = context.agent
    if (agent === undefined) return resolved
    const state = config.mode === 'stable-proxy'
      ? prepareStableState(agent)
      : prepareDynamicState(agent, latestTurn(agent))
    const visibleNames = config.mode === 'stable-proxy'
      ? new Set([...state.stableNames ?? [], 'run_code'])
      : new Set(agent.ctx.tools.schemas(agent).map(schema => schema.name))
    const deferredNames = config.mode === 'stable-proxy'
      ? new Set(state.progressive.catalog.tools.keys())
      : new Set<string>()
    const guidance = new Map<string, string>()
    const sections = []
    for (const section of resolved.sections) {
      const guided = config.mode === 'stable-proxy' && config.deferToolGuidance
        ? deferredToolForSection(section.name, deferredNames)
        : undefined
      if (guided !== undefined) {
        const previous = guidance.get(guided)
        guidance.set(guided, previous === undefined ? section.text : `${previous}\n\n${section.text}`)
        continue
      }
      sections.push(section.name === 'tools:sdk'
        ? { ...section, text: shapeSdkSection(state, visibleNames, section.text) }
        : section)
    }
    if (config.mode === 'stable-proxy') {
      state.guidance.clear()
      for (const [name, text] of guidance) state.guidance.set(name, text)
      if (state.capabilityText === undefined) {
        state.capabilityText = capabilitySummary(
          state.progressive.catalog,
          config.capabilitySummaryCharacters,
        )
      }
      sections.push({
        name: 'dsh-progressive-tools:capabilities',
        order: 141,
        text: state.capabilityText,
      })
    }
    return {
      ...resolved,
      sections,
    }
  }, { prepend: true })

  ctx.on('agent/created', ({ agent }) => {
    if (config.mode === 'stable-proxy') prepareStableState(agent)
    else prepareDynamicState(agent, latestTurn(agent))
  }, { prepend: true })

  ctx.on('agent/inbox/claimed', ({ agent, turn }) => {
    // Preparing before assembly keeps a live `alwaysVisible` change ahead of the
    // tool snapshot this turn starts with.
    if (config.mode === 'stable-proxy') prepareStableState(agent)
    else prepareDynamicState(agent, turn)
  }, { prepend: true })

  ctx.on('agent/pre-step', async ({ agent, turn }, next): Promise<PreStepDecision> => {
    if (config.mode === 'dynamic') prepareDynamicState(agent, turn)
    return next()
  }, { prepend: true })

  ctx.on('tools/post-execute', async (exec, result, next) => {
    const decision = await next()
    if (!config.resultBudget || config.mode !== 'stable-proxy') return decision
    if (exec.name !== 'run_code' || exec.parent !== undefined || exec.agent === undefined) return decision
    if (result.isError || decision.kind !== 'accept' || Object.hasOwn(decision, 'value')) return decision
    const content = decision.content ?? result.content
    const text = content.map(block => block.type === 'text' ? block.text : '').join('')
    if (text.length <= config.resultBudgetCharacters) return decision
    const budgeted = budgetDispatchContent(
      String(exec.agent.id),
      'run_code',
      content,
      config.resultBudgetCharacters,
    )
    return {
      kind: 'accept',
      content: budgeted,
      ...(decision.additionalContexts === undefined ? {} : { additionalContexts: decision.additionalContexts }),
    }
  }, { prepend: true })

  ctx.on('tools/result', (exec, result) => {
    authorizedProxyParents.delete(exec.token)
    dispatchContent.delete(exec.token)
    if (!result.isError && isRecord(result.value) && typeof result.value.resume === 'string') {
      pendingCumulative.delete(result.value.resume)
    }
    const agent = exec.agent
    if (agent === undefined || result.isError) return
    const state = ensureState(agent)
    if (exec.name === config.toolName) {
      if (config.mode === 'stable-proxy') {
        for (const name of discoveredFromSearchValue(result.value) ?? []) state.discovered.add(name)
        if (statusFromSearchValue(result.value)) state.catalogListed = true
      } else {
        const value = legacyResultFromExecution(result)
        if (value !== undefined) restoreSnapshot(state.progressive, value.state)
        if (!state.catalogDirty) installDynamicRestriction(state)
      }
      return
    }
    if (exec.name === 'skill') {
      applySkillBinding(state, exec.arguments, state.progressive.currentTurn)
      if (config.mode === 'dynamic' && !state.catalogDirty) installDynamicRestriction(state)
      return
    }
    if (config.mode === 'dynamic') touchTool(state.progressive, exec.name, state.progressive.currentTurn)
  })

  ctx.on('tools/change', () => {
    if (restrictionMutationDepth > 0) return
    for (const state of liveStates) state.catalogDirty = true
  })

  ctx.on('agent/disposed', ({ agent }) => {
    const state = states.get(agent)
    if (state === undefined) return
    disposeRestriction(state)
    dropAgentResults(String(agent.id))
    states.delete(agent)
    liveStates.delete(state)
  })

  ctx.effect(() => () => {
    for (const state of liveStates) disposeRestriction(state)
    liveStates.clear()
    authorizedProxyParents.clear()
    pendingCumulative.clear()
    dispatchContent.clear()
    dropAllResults()
  }, 'dsh-progressive-tools.agent-state')
}

/** Validation and profile resolution for the public config. */

import type {
  FamilyDiscovery,
  RepeatDefinitions,
  ResolvedConfig,
  SurfaceProfile,
  ToolGroupConfig,
} from '../types/index.js'
import {
  CODING_PROFILE_PATTERNS,
  DEFAULT_ACTIVATION_GROUP_LIMIT,
  DEFAULT_ALWAYS_VISIBLE,
  DEFAULT_AUTOLOAD_MAX_TOOLS,
  DEFAULT_CAPABILITY_SUMMARY_CHARACTERS,
  DEFAULT_CHARACTERS_PER_TOKEN,
  DEFAULT_DEFER_TOOL_GUIDANCE,
  DEFAULT_DISABLED_TOOLS,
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
import { samePatterns } from './patterns.js'
import type { Config } from './schema.js'

export function nonEmpty(value: string, path: string): string {
  const trimmed = value.trim()
  if (trimmed === '') throw new Error(`${path} must not be empty`)
  return trimmed
}

/** Validate and de-duplicate the exact disabled names while keeping input order. */
export function resolveDisabledTools(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return DEFAULT_DISABLED_TOOLS
  const names = value.map((name, index) => {
    const resolved = nonEmpty(name, `disabledTools[${index}]`)
    if (resolved.includes('*')) {
      throw new Error(`disabledTools[${index}] must be an exact tool name; wildcards are not supported`)
    }
    return resolved
  })
  // The Code Mode transport is not a selectable tool.
  return [...new Set(names)].filter(name => name !== 'run_code')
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
  const disabledTools = resolveDisabledTools(liveValue(config.disabledTools))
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
    disabledTools,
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
export function liveValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value
  const getter = Reflect.get(value, 'get')
  return typeof getter === 'function' ? Reflect.apply(getter, value, []) : value
}

function uniquePatterns(patterns: readonly string[]): readonly string[] {
  return [...new Set(patterns)]
}

export function surfacePatterns(explicit: readonly string[] | undefined, profile: SurfaceProfile): readonly string[] {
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

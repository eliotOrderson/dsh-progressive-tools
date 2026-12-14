/** The public plugin config: the interface consumers see and its schema. */

import type { InferValue } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import type {
  FamilyDiscovery,
  ProgressiveMode,
  RepeatDefinitions,
  SkillBindingConfig,
  SurfaceProfile,
  ToolGroupConfig,
} from '../types/index.js'
import {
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
  DEFAULT_STATUS_GRANTS_DISCOVERY,
  DEFAULT_TOOL_NAME,
} from './defaults.js'

export type JsonValue = InferValue<{ type: 'json' }>

export interface Config {
  /** Stable proxy is cache-friendly; dynamic exposes changing native families. */
  readonly mode?: ProgressiveMode
  /** Registered discovery tool name. */
  readonly toolName?: string
  /** Registered stable dispatcher name. */
  readonly dispatchToolName?: string
  /** Tool-name wildcard patterns that stay directly visible. */
  readonly alwaysVisible?: readonly string[]
  /** Exact tool names the model must not see, discover, or call. */
  readonly disabledTools?: readonly string[]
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
  // Volatile for the same reason; exact names only, never patterns.
  disabledTools: z.array(z.string()).default([...DEFAULT_DISABLED_TOOLS]).volatile(),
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

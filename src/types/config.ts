/** Mode switches, family rules, and the resolved config shape. */

export interface ToolGroupConfig {
  readonly id: string
  readonly description?: string
  readonly aliases?: readonly string[]
  readonly include: readonly string[]
  readonly exclude?: readonly string[]
}

export interface SkillBindingConfig {
  readonly skill: string
  readonly groups: readonly string[]
}

export type ProgressiveMode = 'stable-proxy' | 'dynamic'
export type SurfaceProfile = 'default' | 'coding' | 'auto'
export type RepeatDefinitions = 'compact' | 'full'
export type FamilyDiscovery = 'family' | 'matched'

export interface ResolvedConfig {
  readonly mode: ProgressiveMode
  readonly toolName: string
  readonly dispatchToolName: string
  readonly alwaysVisible: readonly string[]
  /** Exact names kept off the direct surface and out of the deferred catalog. */
  readonly disabledTools: readonly string[]
  readonly groups: readonly ToolGroupConfig[]
  readonly skillBindings: readonly SkillBindingConfig[]
  readonly maxResults: number
  readonly activationGroupLimit: number
  readonly maxActiveGroups: number
  readonly maxActiveToolTokens: number
  readonly retentionTurns: number
  readonly charactersPerToken: number
  readonly requireDiscovery: boolean
  readonly statusGrantsDiscovery: boolean
  readonly deferToolGuidance: boolean
  /** Restore the v2 search value and the v1 dispatch envelope. */
  readonly legacyResults: boolean
  /** Character budget for one stable search result, including guidance and wrapper. */
  readonly maxResultCharacters: number
  readonly profile: SurfaceProfile
  readonly repeatDefinitions: RepeatDefinitions
  readonly capabilitySummaryCharacters: number
  /** Budget model-visible direct dispatch content. Program values stay intact. */
  readonly resultBudget: boolean
  readonly resultBudgetCharacters: number
  readonly familyDiscovery: FamilyDiscovery
  /** When positive, a deferred catalog no larger than this is placed on the frozen surface. */
  readonly autoloadMaxTools: number
}

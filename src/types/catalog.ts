/** Tool schemas, grouped catalogs, and search matches. */

export interface ToolSchemaView {
  readonly name: string
  readonly description: string
  readonly parameters: Readonly<Record<string, unknown>>
}

export interface CatalogTool extends ToolSchemaView {
  readonly estimatedTokens: number
  readonly searchText: string
}

export interface ToolGroup {
  readonly id: string
  readonly description: string
  readonly aliases: readonly string[]
  readonly tools: readonly CatalogTool[]
  readonly estimatedTokens: number
  readonly searchText: string
  /** True when the group was inferred from a shared name prefix. */
  readonly automatic: boolean
}

export interface ToolCatalog {
  readonly tools: ReadonlyMap<string, CatalogTool>
  readonly groups: ReadonlyMap<string, ToolGroup>
  readonly toolToGroup: ReadonlyMap<string, string>
  readonly totalEstimatedTokens: number
}

export interface SearchMatch {
  readonly group: string
  readonly description: string
  readonly score: number
  readonly estimatedTokens: number
  readonly tools: readonly string[]
}

/** One exact deferred definition returned by stable-proxy discovery. */
export interface DeferredToolMatch extends ToolSchemaView {
  readonly group: string
  readonly score: number
  readonly estimatedTokens: number
  /** Every member name of the owning family, so siblings surface in one search. */
  readonly groupTools: readonly string[]
}

/** One browsable deferred family listed by the stable-proxy status action. */
export interface DeferredGroupSummary {
  readonly id: string
  readonly description: string
  readonly tools: readonly string[]
}

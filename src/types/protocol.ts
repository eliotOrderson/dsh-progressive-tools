/** Canonical tool result values and the state they carry across turns. */

import type { DeferredGroupSummary, DeferredToolMatch, SearchMatch } from './catalog.js'

export interface ProxySearchResultValue {
  readonly protocol: 'dsh-progressive-tools/v2'
  readonly mode: 'stable-proxy'
  readonly action: 'search' | 'status'
  readonly query: string
  readonly matches: readonly DeferredToolMatch[]
  /** Complete deferred family catalog, included by the status action. */
  readonly groups?: readonly DeferredGroupSummary[]
  readonly stableTools: readonly string[]
  /** Names newly discovered by this call; earlier discoveries are not repeated. */
  readonly discoveredTools: readonly string[]
  /** Cumulative number of discovered deferred tools. */
  readonly discoveredCount: number
  /**
   * Cumulative discovered names. Carried in presentation metadata for resume
   * and stripped from the rendered text to keep conversation growth bounded.
   */
  readonly allDiscoveredTools: readonly string[]
  readonly catalogTools: number
  readonly estimatedVisibleTokens: number
  readonly estimatedCatalogTokens: number
  readonly estimatedSavedTokens: number
  readonly instruction: string
}

export interface ActiveGroupState {
  readonly id: string
  readonly activatedAtTurn: number
  readonly lastUsedTurn: number
}

export interface StateSnapshot {
  readonly activeGroups: readonly ActiveGroupState[]
}

export interface SearchResultValue {
  readonly protocol: 'dsh-progressive-tools/v1'
  readonly action: 'search' | 'status' | 'reset'
  readonly query: string
  readonly matches: readonly SearchMatch[]
  readonly activatedGroups: readonly string[]
  readonly evictedGroups: readonly string[]
  readonly activeGroups: readonly string[]
  readonly activeTools: readonly string[]
  readonly estimatedActiveTokens: number
  readonly estimatedCatalogTokens: number
  readonly estimatedSavedTokens: number
  readonly catalogTools: number
  readonly state: StateSnapshot
}

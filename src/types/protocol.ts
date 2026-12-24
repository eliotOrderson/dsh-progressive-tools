/** Canonical tool result values. */

import type { DeferredToolMatch } from './catalog.js'

export interface ProxySearchResultValue {
  readonly protocol: 'dsh-progressive-tools/v2'
  readonly mode: 'stable-proxy'
  readonly action: 'search'
  readonly query: string
  readonly matches: readonly DeferredToolMatch[]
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

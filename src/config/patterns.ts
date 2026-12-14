/**
 * Tool-name and pattern matching shared by the surface rules, catalog grouping,
 * and the remote management page. This module is the host-facing alias for the
 * dependency-free matcher in `src/shared/patterns.ts`.
 */

import type { ToolCatalog } from '../types/index.js'
import { matchesToolName } from '../shared/patterns.js'

export { matchesToolName, samePatterns } from '../shared/patterns.js'

export function matchingToolNames(catalog: ToolCatalog, patterns: readonly string[]): string[] {
  return [...catalog.tools.keys()].filter(name => matchesToolName(name, patterns))
}

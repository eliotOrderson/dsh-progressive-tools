/**
 * Tool-name and pattern matching shared by the surface rules, catalog grouping,
 * and the remote management page. This is the lowest shared layer: it must not
 * import the catalog, protocol, or runtime modules.
 */

import type { ToolCatalog } from '../types/index.js'

export function samePatterns(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((pattern, index) => pattern === right[index])
}

function wildcard(pattern: string): RegExp {
  const escaped = pattern.replace(/[|\\{}()[\]^$+?.]/g, String.raw`\$&`)
  return new RegExp(`^${escaped.replaceAll('*', '.*')}$`, 'i')
}

export function matchesToolName(name: string, patterns: readonly string[]): boolean {
  return patterns.some(pattern => wildcard(pattern).test(name))
}

export function matchingToolNames(catalog: ToolCatalog, patterns: readonly string[]): string[] {
  return [...catalog.tools.keys()].filter(name => matchesToolName(name, patterns))
}

/**
 * Tool-name matching shared by the host and the management page. This module
 * must stay dependency-free so the browser bundle can include it unchanged.
 */

export function samePatterns(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((pattern, index) => pattern === right[index])
}

export function wildcard(pattern: string): RegExp {
  const escaped = pattern.replace(/[|\\{}()[\]^$+?.]/g, String.raw`\$&`)
  return new RegExp(`^${escaped.replaceAll('*', '.*')}$`, 'i')
}

export function matchesToolName(name: string, patterns: readonly string[]): boolean {
  return patterns.some(pattern => wildcard(pattern).test(name))
}

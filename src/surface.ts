/**
 * The rules that decide which registered tools this composition keeps on the
 * stable surface. Shared by request assembly and the management page so both
 * report the same surface.
 */

import type { ResolvedConfig } from './types.js'
import { matchesToolName } from './catalog.js'
import { CODING_PROFILE_PATTERNS, DEFAULT_ALWAYS_VISIBLE } from './defaults.js'

/** The only schema field the surface rules read. */
export interface SurfaceSchema {
  readonly name: string
}

export function samePatterns(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((pattern, index) => pattern === right[index])
}

function patternSurfaceNames(schemas: readonly SurfaceSchema[], config: ResolvedConfig): Set<string> {
  let patterns = config.alwaysVisible
  if (config.profile === 'auto' && samePatterns(patterns, DEFAULT_ALWAYS_VISIBLE)) {
    const terminal = schemas.some(schema =>
      schema.name !== 'run_code' && matchesToolName(schema.name, CODING_PROFILE_PATTERNS),
    )
    if (terminal) patterns = [...DEFAULT_ALWAYS_VISIBLE, ...CODING_PROFILE_PATTERNS]
  }
  return new Set(schemas
    .filter(schema => schema.name === config.toolName
      || schema.name === config.dispatchToolName
      || (config.resultBudget && schema.name === 'tool_result_read')
      || matchesToolName(schema.name, patterns))
    .map(schema => schema.name))
}

/**
 * Freeze the direct surface for one composition snapshot.
 * @param schemas - visible schemas at first assembly.
 * @param config - resolved config.
 * @returns the names kept directly available, including the plugin's own tools.
 */
export function stableSurfaceNames(schemas: readonly SurfaceSchema[], config: ResolvedConfig): Set<string> {
  const names = patternSurfaceNames(schemas, config)
  if (config.autoloadMaxTools <= 0) return names
  const deferred = schemas.filter(schema => schema.name !== 'run_code' && !names.has(schema.name))
  if (deferred.length > 0 && deferred.length <= config.autoloadMaxTools) {
    for (const schema of deferred) names.add(schema.name)
  }
  return names
}

/**
 * Whether autoload, not `alwaysVisible`, currently supplies the remaining tools.
 * @param schemas - visible schemas.
 * @param config - resolved config.
 * @returns true when every deferred tool fits the autoload budget.
 */
export function autoloadsSurface(schemas: readonly SurfaceSchema[], config: ResolvedConfig): boolean {
  if (config.autoloadMaxTools <= 0) return false
  const stable = patternSurfaceNames(schemas, config)
  const deferred = schemas.filter(schema => schema.name !== 'run_code' && !stable.has(schema.name))
  return deferred.length > 0 && deferred.length <= config.autoloadMaxTools
}

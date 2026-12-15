/**
 * The rules that decide which registered tools this composition keeps on the
 * stable surface. Shared by request assembly and the management page so both
 * report the same surface.
 */

import type { ResolvedConfig } from '../types/index.js'
import { matchesToolName, samePatterns } from './patterns.js'
import { CODING_PROFILE_PATTERNS, DEFAULT_ALWAYS_VISIBLE } from './defaults.js'
import { surfaceNames, type SurfaceTool } from '../shared/surface.js'

/** The only schema field the surface rules read. */
export interface SurfaceSchema {
  readonly name: string
}

/**
 * Names the plugin keeps directly callable regardless of patterns. Dynamic
 * mode only registers the discovery tool, so the transport exemptions are
 * stable-mode only.
 */
export function fixedSurfaceNames(config: ResolvedConfig): ReadonlySet<string> {
  const names = new Set<string>([config.toolName])
  if (config.mode === 'stable-proxy') {
    names.add(config.dispatchToolName)
    if (config.resultBudget) names.add('tool_result_read')
  }
  return names
}

function surfacePatterns(schemas: readonly SurfaceSchema[], config: ResolvedConfig): readonly string[] {
  let patterns = config.alwaysVisible
  if (config.profile === 'auto' && samePatterns(patterns, DEFAULT_ALWAYS_VISIBLE)) {
    const terminal = schemas.some(schema =>
      schema.name !== 'run_code' && matchesToolName(schema.name, CODING_PROFILE_PATTERNS),
    )
    if (terminal) patterns = [...DEFAULT_ALWAYS_VISIBLE, ...CODING_PROFILE_PATTERNS]
  }
  return patterns
}

function surfaceTools(
  schemas: readonly SurfaceSchema[],
  fixed: ReadonlySet<string>,
): SurfaceTool[] {
  return schemas.map(schema => ({
    name: schema.name,
    fixed: fixed.has(schema.name),
    autoloadable: schema.name !== 'run_code',
  }))
}

function patternSurfaceNames(schemas: readonly SurfaceSchema[], config: ResolvedConfig): Set<string> {
  const fixed = fixedSurfaceNames(config)
  return surfaceNames(
    surfaceTools(schemas, fixed),
    surfacePatterns(schemas, config),
    false,
    new Set(config.disabledTools),
  )
}

/**
 * Freeze the direct surface for one composition snapshot.
 * @param schemas - visible schemas at first assembly.
 * @param config - resolved config.
 * @returns the names kept directly available, including the plugin's own tools.
 */
export function stableSurfaceNames(schemas: readonly SurfaceSchema[], config: ResolvedConfig): Set<string> {
  const fixed = fixedSurfaceNames(config)
  return surfaceNames(
    surfaceTools(schemas, fixed),
    surfacePatterns(schemas, config),
    autoloadsSurface(schemas, config),
    new Set(config.disabledTools),
  )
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
  const disabled = new Set(config.disabledTools)
  const deferred = schemas.filter(schema =>
    schema.name !== 'run_code' && !stable.has(schema.name) && !disabled.has(schema.name),
  )
  return deferred.length > 0 && deferred.length <= config.autoloadMaxTools
}
/**
 * Initial direct surface before any per-session choices. Stable mode keeps the
 * profile/autoload rules; dynamic mode starts only with its discovery tool and
 * pattern matches, matching the legacy activation path.
 */
export function baseSurfaceNames(
  schemas: readonly SurfaceSchema[],
  config: ResolvedConfig,
): Set<string> {
  if (config.mode === 'stable-proxy') return stableSurfaceNames(schemas, config)
  const disabled = new Set(config.disabledTools)
  return new Set(schemas
    .filter(schema => schema.name === config.toolName
      || (!disabled.has(schema.name) && matchesToolName(schema.name, config.alwaysVisible)))
    .map(schema => schema.name))
}

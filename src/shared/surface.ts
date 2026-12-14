/**
 * Surface selection and one-step rewrites shared by the host and the page.
 * Keeping both callers on these functions is what prevents the stored config
 * and the optimistic page preview from drifting apart.
 */

import { matchesToolName } from './patterns.js'

/** The only fields the surface rules read from a tool entry. */
export interface SurfaceTool {
  readonly name: string
  readonly fixed: boolean
  /** Autoload may add this tool; the host excludes the PTC transport. */
  readonly autoloadable?: boolean
}

export interface SurfaceChange {
  readonly visible: string[]
  readonly disabled: string[]
}

/** The names the page currently shows as enabled, from its live lists. */
export function surfaceNames(
  tools: readonly SurfaceTool[],
  patterns: readonly string[],
  autoload: boolean,
  disabled: ReadonlySet<string>,
): Set<string> {
  const set = new Set<string>()
  for (const tool of tools) {
    if (!tool.fixed && disabled.has(tool.name)) continue
    if (tool.fixed || (autoload && tool.autoloadable !== false) || matchesToolName(tool.name, patterns)) {
      set.add(tool.name)
    }
  }
  return set
}

/**
 * Apply one tri-state change and rewrite the visibility patterns while keeping
 * the ones the user never contradicted. A pattern survives only if every tool
 * it covers is still enabled; otherwise the remaining matches become exact
 * names. Disabled names are never matched, so a covering wildcard cannot bring
 * one back.
 */
export function nextSurface(
  tools: readonly SurfaceTool[],
  patterns: readonly string[],
  disabled: ReadonlySet<string>,
  autoload: boolean,
  name: string,
  state: 'enabled' | 'pending' | 'disabled',
): SurfaceChange {
  const target = tools.find(tool => tool.name === name)
  if (target === undefined || target.fixed) {
    return { visible: [...patterns], disabled: [...disabled] }
  }
  const nextDisabled = new Set(disabled)
  if (state === 'disabled') nextDisabled.add(name)
  else nextDisabled.delete(name)
  const currently = surfaceNames(tools, patterns, autoload, nextDisabled)
  if (state === 'enabled') currently.add(name)
  else currently.delete(name)
  const kept = []
  for (const pattern of patterns) {
    const covered = tools.filter(tool => !tool.fixed && matchesToolName(tool.name, [pattern]))
    if (covered.every(tool => currently.has(tool.name))) kept.push(pattern)
  }
  for (const tool of tools) {
    if (tool.fixed || !currently.has(tool.name)) continue
    if (matchesToolName(tool.name, kept)) continue
    kept.push(tool.name)
  }
  return { visible: kept, disabled: [...nextDisabled].sort() }
}

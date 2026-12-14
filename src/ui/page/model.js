import { surfaceNames } from '../../shared/surface.js'
import { groupPending } from '../grouping.js'

function byFixedThenName(left, right) {
  return Number(right.fixed) - Number(left.fixed) || left.name.localeCompare(right.name)
}

/**
 * Derive the three page sections from the catalog snapshot and the live lists.
 * Before both lists are loaded, the snapshot's per-tool flags remain the only
 * authority; after a save they are stale and the lists win.
 */
export function deriveView(catalog, patterns, disabled) {
  if (catalog === null) {
    return {
      visible: new Set(),
      disabledSet: new Set(),
      active: [],
      disabledTools: [],
      pending: [],
      pendingGroups: { builtin: [], plugins: [] },
    }
  }
  const disabledSet = new Set(disabled ?? [])
  const visible = patterns === null || disabled === null
    ? new Set(catalog.tools.filter(tool => tool.fixed || tool.enabled).map(tool => tool.name))
    : surfaceNames(catalog.tools, patterns, catalog.autoload === true, disabledSet)
  const active = catalog.tools.filter(tool => visible.has(tool.name)).sort(byFixedThenName)
  const disabledTools = catalog.tools.filter(tool => !tool.fixed && disabledSet.has(tool.name))
  const pending = catalog.tools
    .filter(tool => !visible.has(tool.name) && !disabledSet.has(tool.name))
    .sort(byFixedThenName)
  return {
    visible,
    disabledSet,
    active,
    disabledTools,
    pending,
    pendingGroups: groupPending(pending, catalog.groups ?? []),
  }
}

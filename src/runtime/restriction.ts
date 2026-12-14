/**
 * The tool restriction that hides deferred families from the agent's own view,
 * plus the catalog rebuild and prepare steps that keep it in sync. All mutable
 * bookkeeping lives on the runtime object.
 */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import { buildCatalog } from '../catalog/build.js'
import { matchesToolName, samePatterns } from '../config/patterns.js'
import { fixedSurfaceNames, stableSurfaceNames } from '../config/surface.js'
import { cloneSchemas } from '../protocol/events.js'
import { ensureState, restoreFromEvents } from './agent-state.js'
import type { AgentState } from './agent-state.js'
import { expireGroups, restoreSnapshot, snapshotState } from './progressive.js'
import type { Runtime } from './install.js'

function mutateRestriction<T>(runtime: Runtime, operation: () => T): T {
  runtime.restrictionMutationDepth += 1
  try {
    return operation()
  } finally {
    runtime.restrictionMutationDepth -= 1
  }
}

// Tools registered in the agent's own scope cannot be restricted away, so
// they are always directly callable and must never enter the deferred catalog.
export function ownScopedNames(runtime: Runtime, agent: Agent): Set<string> {
  const scoped = (agent as { ctx?: Context }).ctx
  if (scoped === undefined) return new Set()
  const hideInherited = mutateRestriction(runtime, () => scoped.tools.restrict({ allow: [] }))
  try {
    return new Set(scoped.tools.schemas(agent).map(schema => schema.name))
  } finally {
    mutateRestriction(runtime, hideInherited)
  }
}

export function disposeRestriction(runtime: Runtime, state: AgentState): void {
  const dispose = state.restriction
  state.restriction = undefined
  if (dispose !== undefined) mutateRestriction(runtime, dispose)
}

function rebuildStableCatalog(runtime: Runtime, state: AgentState): void {
  const config = runtime.config
  // The stable restriction hides deferred tools from the agent's own view, so
  // a rebuild under it would observe only the surface and empty the catalog.
  // Lift it first; prepareStableState reinstalls it after the rebuild.
  disposeRestriction(runtime, state)
  const ownNames = ownScopedNames(runtime, state.agent)
  const schemas = cloneSchemas(state.agent.ctx.tools.schemas(state.agent))
  if (state.stableNames === undefined) {
    const surface = stableSurfaceNames(schemas, config)
    // Freeze what would have been direct without disabled entries. A later
    // disabled-only edit filters this set instead of rescanning live schemas,
    // so a tool registered after the first assembly cannot be promoted.
    state.stableCandidates = new Set([
      ...surface,
      ...stableSurfaceNames(schemas, { ...config, disabledTools: [] }),
    ])
    state.stableNames = surface
    state.patterns = [...config.alwaysVisible]
  } else {
    const disabled = new Set(config.disabledTools)
    const fixed = fixedSurfaceNames(config)
    state.stableNames = new Set([...state.stableCandidates ?? state.stableNames]
      .filter(name => !disabled.has(name) || ownNames.has(name) || fixed.has(name)))
  }
  state.disabled = [...config.disabledTools]
  for (const name of ownNames) {
    if (name !== 'run_code') state.stableNames.add(name)
  }
  const disabled = new Set(config.disabledTools)
  const managed = schemas.filter(schema =>
    schema.name !== 'run_code'
    && !state.stableNames!.has(schema.name)
    && !disabled.has(schema.name),
  )
  state.progressive.catalog = buildCatalog(managed, config.groups, config.charactersPerToken)
  // Discovered names deliberately survive registry refreshes (for example a
  // provider reconnect); dispatch validates catalog membership at call time.
  if (!state.restored) {
    restoreFromEvents(runtime, state)
    state.restored = true
  }
  state.catalogDirty = false
}

function rebuildDynamicCatalog(runtime: Runtime, state: AgentState): void {
  const config = runtime.config
  const previous = snapshotState(state.progressive)
  disposeRestriction(runtime, state)
  const ownNames = ownScopedNames(runtime, state.agent)
  const unrestricted = cloneSchemas(state.agent.ctx.tools.schemas(state.agent))
  const restrictable = unrestricted.filter(schema => !ownNames.has(schema.name))
  const disabled = new Set(config.disabledTools)
  const eagerNames = new Set(restrictable
    .filter(schema => schema.name === config.toolName
      || (!disabled.has(schema.name) && matchesToolName(schema.name, config.alwaysVisible)))
    .map(schema => schema.name))
  const managed = restrictable.filter(schema =>
    !disabled.has(schema.name) && !eagerNames.has(schema.name),
  )
  state.progressive.catalog = buildCatalog(managed, config.groups, config.charactersPerToken)
  state.restrictableNames = new Set(restrictable
    .filter(schema => !disabled.has(schema.name))
    .map(schema => schema.name))
  state.eagerNames = eagerNames
  state.disabledNames = new Set([...disabled].filter(name => !ownNames.has(name) && !eagerNames.has(name)))
  if (state.restored) restoreSnapshot(state.progressive, previous)
  else {
    restoreFromEvents(runtime, state)
    state.restored = true
  }
  state.catalogDirty = false
}

export function installDynamicRestriction(runtime: Runtime, state: AgentState): void {
  disposeRestriction(runtime, state)
  const allow = new Set(state.eagerNames)
  for (const groupId of state.progressive.active.keys()) {
    const group = state.progressive.catalog.groups.get(groupId)
    if (group === undefined) continue
    for (const tool of group.tools) {
      if (state.restrictableNames.has(tool.name)) allow.add(tool.name)
    }
  }
  state.restriction = mutateRestriction(runtime, () => state.agent.ctx.tools.restrict({ allow: [...allow].sort() }))
}

function installStableRestriction(runtime: Runtime, state: AgentState): void {
  disposeRestriction(runtime, state)
  const desired = state.stableNames
  if (desired === undefined) return
  const ownNames = ownScopedNames(runtime, state.agent)
  const unrestricted = state.agent.ctx.tools.schemas(state.agent).map(schema => schema.name)
  const allow = unrestricted
    .filter(name => name !== 'run_code' && !ownNames.has(name) && desired.has(name))
    .sort()
  if (allow.length === 0) return
  state.restriction = mutateRestriction(runtime, () => state.agent.ctx.tools.restrict({ allow }))
}

export function prepareStableState(runtime: Runtime, agent: Agent): AgentState {
  runtime.refreshSurface()
  const state = ensureState(runtime, agent)
  const patternsChanged = !samePatterns(state.patterns, runtime.config.alwaysVisible)
  const disabledChanged = !samePatterns(state.disabled, runtime.config.disabledTools)
  const previousGroups = new Set(state.progressive.catalog.groups.keys())
  if (patternsChanged || disabledChanged) {
    state.patterns = [...runtime.config.alwaysVisible]
    state.disabled = [...runtime.config.disabledTools]
    if (patternsChanged) {
      state.stableNames = undefined
      state.stableCandidates = undefined
    }
    state.catalogDirty = true
  }
  const rebuilt = state.catalogDirty
  if (rebuilt) rebuildStableCatalog(runtime, state)
  // Keep the frozen summary for a disabled-only edit unless a family appeared
  // or disappeared. The late-registration freeze still wins over a stale but
  // harmless summary; an empty family must disappear from the prompt.
  const groupsChanged = previousGroups.size !== state.progressive.catalog.groups.size
    || [...previousGroups].some(id => !state.progressive.catalog.groups.has(id))
  if (patternsChanged || (disabledChanged && groupsChanged)) state.capabilityText = undefined
  if (rebuilt || state.restriction === undefined) installStableRestriction(runtime, state)
  // Fixed and agent-scope names stay directly callable, so they are not denied.
  state.disabledNames = new Set(state.disabled.filter(name => !state.stableNames?.has(name)))
  return state
}

export function prepareDynamicState(runtime: Runtime, agent: Agent, turn: number): AgentState {
  runtime.refreshSurface()
  const state = ensureState(runtime, agent)
  if (!samePatterns(state.patterns, runtime.config.alwaysVisible)
    || !samePatterns(state.disabled, runtime.config.disabledTools)) {
    state.patterns = [...runtime.config.alwaysVisible]
    state.disabled = [...runtime.config.disabledTools]
    state.catalogDirty = true
  }
  state.progressive.currentTurn = Math.max(state.progressive.currentTurn, turn)
  if (state.catalogDirty) rebuildDynamicCatalog(runtime, state)
  expireGroups(state.progressive, state.progressive.currentTurn, runtime.config)
  installDynamicRestriction(runtime, state)
  return state
}

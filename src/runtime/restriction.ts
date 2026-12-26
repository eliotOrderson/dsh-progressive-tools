/**
 * The tool restriction that hides deferred families from the agent's own view,
 * plus the catalog rebuild and prepare steps that keep it in sync. All mutable
 * bookkeeping lives on the runtime object.
 */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { buildCatalog } from '../catalog/build.js'
import { samePatterns } from '../config/patterns.js'
import { fixedSurfaceNames, stableSurfaceNames } from '../config/surface.js'
import { cloneSchemas } from '../protocol/events.js'
import { resolveSessionSurface } from '../shared/session-surface.js'
import { sameOverrides } from '../shared/session.js'
import { ensureState, restoreFromEvents } from './agent-state.js'
import type { AgentState } from './agent-state.js'
import { classifyToolTarget } from './target.js'
import type { Runtime } from './install.js'
import type { ToolCatalog } from '../types/index.js'

function catalogMembers(catalog: ToolCatalog): ReadonlySet<string> {
  const members = new Set<string>()
  for (const group of catalog.groups.values()) {
    for (const tool of group.tools) members.add(`${group.id}\u0000${tool.name}`)
  }
  return members
}

function sameMembers(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  return left.size === right.size && [...left].every(member => right.has(member))
}

function isRestrictable(state: AgentState, name: string): boolean {
  let dispose: (() => void) | undefined
  try {
    dispose = state.agent.ctx.tools.restrict({ allow: [name] })
    return true
  } catch {
    return false
  } finally {
    dispose?.()
  }
}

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
    return new Set(scoped.tools.getAll(agent).map(definition => definition.name))
  } finally {
    mutateRestriction(runtime, hideInherited)
  }
}

export function disposeRestriction(runtime: Runtime, state: AgentState): void {
  const dispose = state.restriction
  state.restriction = undefined
  state.restrictionAllow = undefined
  if (dispose !== undefined) mutateRestriction(runtime, dispose)
}

function withUnrestrictedView<T>(runtime: Runtime, state: AgentState, operation: () => T): T {
  const dispose = state.restriction
  const allow = state.restrictionAllow
  if (dispose === undefined || allow === undefined) return operation()
  state.restriction = undefined
  mutateRestriction(runtime, dispose)
  try {
    return operation()
  } finally {
    state.restriction = mutateRestriction(runtime, () => state.agent.ctx.tools.restrict({ allow: [...allow] }))
    state.restrictionAllow = allow
  }
}

function currentVisibleNames(runtime: Runtime, state: AgentState): Set<string> {
  return withUnrestrictedView(runtime, state, () =>
    new Set(state.agent.ctx.tools.getAll(state.agent).map(definition => definition.name)))
}

export function resolveVisibleTool(runtime: Runtime, state: AgentState, name: string) {
  return withUnrestrictedView(runtime, state, () => state.agent.ctx.tools.get(name, state.agent))
}

export function resolveAgentTool(runtime: Runtime, agent: Agent, name: string) {
  return resolveVisibleTool(runtime, prepareStableState(runtime, agent), name)
}

/**
 * A PTC root exposes only `run_code` through `ctx.tools`; its bindings are not
 * reachable through any public enumeration API in the host. Leave the surface
 * alone rather than replacing the generated SDK with an empty one.
 */
function preparePtcRoot(runtime: Runtime, state: AgentState): boolean {
  const entries = state.agent.ctx.tools.getAll(state.agent)
  const ptc = entries.length === 1 && entries[0]?.name === 'run_code'
  if (ptc) {
    if (!state.ptcRoot) {
      runtime.ctx.logger.warn('progressive-tools: PTC root registries are not supported; leaving the tool surface unchanged')
    }
    state.ptcRoot = true
    disposeRestriction(runtime, state)
    clearInjected(state)
    return true
  }
  if (state.ptcRoot) {
    state.ptcRoot = false
    state.catalogDirty = true
  }
  return false
}

function rebuildStableCatalog(runtime: Runtime, state: AgentState): void {
  const config = runtime.config
  // The stable restriction hides deferred tools from the agent's own view, so
  // a rebuild under it would observe only the surface and empty the catalog.
  // Lift it first; prepareStableState reinstalls it after the rebuild.
  disposeRestriction(runtime, state)
  const ownNames = ownScopedNames(runtime, state.agent)
  const schemas = cloneSchemas(state.agent.ctx.tools.getAll(state.agent))
  state.visibleNames = new Set([...schemas.map(schema => schema.name), ...ownNames])
  const fixed = fixedSurfaceNames(config)
  if (state.stableCandidates === undefined) {
    // Exact alwaysVisible entries may be offered by an inclusion that gates
    // them per Agent (for example a provider-readiness check). Allow those
    // names in advance; names unknown at this freeze stay late registrations.
    const knownExact = config.alwaysVisible
      .filter(pattern => !pattern.includes('*'))
      .filter(name => !ownNames.has(name)
        && !fixed.has(name)
        && !schemas.some(schema => schema.name === name)
        && isRestrictable(state, name))
    const candidates = [...new Set([
      ...schemas.map(schema => schema.name),
      ...knownExact,
    ])].map(name => ({ name }))
    const surface = stableSurfaceNames(candidates, config)
    // Freeze the global direct candidates before any session choices. A later
    // global disabled-only edit filters this set instead of rescanning live
    // schemas, so a tool registered after the first assembly cannot become
    // directly visible without an explicit session choice.
    state.stableCandidates = new Set([
      ...surface,
      ...stableSurfaceNames(candidates, { ...config, disabledTools: [] }),
    ])
    state.patterns = [...config.alwaysVisible]
  }
  const globalDisabled = new Set(config.disabledTools)
  const baseEnabled = new Set([...state.stableCandidates].filter(name => !globalDisabled.has(name)))
  for (const name of ownNames) baseEnabled.add(name)
  const surfaceNames = new Set([
    ...schemas.map(schema => schema.name),
    ...ownNames,
    ...state.stableCandidates,
  ])
  const surface = resolveSessionSurface(
    [...surfaceNames]
      .filter(name => name !== 'run_code')
      .map(name => ({
        name,
        fixed: fixed.has(name) || ownNames.has(name),
        autoloadable: true,
      })),
    baseEnabled,
    globalDisabled,
    state.overrides,
  )
  const available = new Set(schemas.map(schema => schema.name))
  state.stableNames = new Set(surface.enabled)
  state.disabled = [...config.disabledTools]
  state.disabledNames = new Set([...surface.disabled]
    .filter(name => available.has(name) && !ownNames.has(name) && !fixed.has(name)))
  const managed = schemas.filter(schema =>
    schema.name !== 'run_code'
    && !state.stableNames!.has(schema.name)
    && !state.disabledNames.has(schema.name),
  )
  state.catalog = buildCatalog(managed, config.groups, config.charactersPerToken)
  // Discovered names deliberately survive registry refreshes (for example a
  // provider reconnect); dispatch validates catalog membership at call time.
  if (!state.restored) {
    restoreFromEvents(runtime, state)
    state.restored = true
  }
  state.catalogDirty = false
}

function installStableRestriction(runtime: Runtime, state: AgentState): void {
  disposeRestriction(runtime, state)
  const desired = state.stableNames
  if (desired === undefined) return
  const ownNames = ownScopedNames(runtime, state.agent)
  const current = new Set(state.agent.ctx.tools.getAll(state.agent).map(definition => definition.name))
  const allow = [...desired]
    .filter(name => name !== 'run_code'
      && !ownNames.has(name)
      && (current.has(name) || isRestrictable(state, name)))
    .sort()
  if (allow.length === 0) return
  state.restriction = mutateRestriction(runtime, () => state.agent.ctx.tools.restrict({ allow }))
  state.restrictionAllow = allow
}

export function syncInjected(runtime: Runtime, state: AgentState, refreshDefinitions = false): void {
  if (!runtime.config.mode.includes('native-call') || state.ptcRoot) {
    clearInjected(state)
    return
  }
  const setInjected = runtime.setInjected
  if (setInjected === undefined) {
    throw new Error('a mode set that includes native-call requires ToolsService.setInjected from the stable-direct host patch')
  }
  const desired = new Set<string>()
  for (const name of [...state.directCallable, ...state.skillGranted]) {
    if (classifyToolTarget(state, name) === 'deferred') desired.add(name)
  }
  const namesChanged = !sameMembers(state.injectedNames, desired)
  if (!namesChanged && !refreshDefinitions) return
  const current = withUnrestrictedView(runtime, state, () => {
    const definitions = new Map<string, ToolDefinition>()
    for (const name of desired) {
      const definition = state.agent.ctx.tools.get(name, state.agent)
      if (definition !== undefined) definitions.set(name, definition)
    }
    return definitions
  })
  if (!namesChanged && state.injectedTools !== undefined
    && current.size === state.injectedTools.size
    && [...current].every(([name, definition]) => state.injectedTools?.get(name) === definition)) return
  clearInjected(state)
  if (desired.size === 0) return
  const disposer = withUnrestrictedView(runtime, state, () =>
    setInjected(state.agent, [...desired].sort()))
  state.injected = disposer
  const resolved = new Set(disposer.resolved ?? [])
  state.injectedNames = resolved
  state.injectedTools = new Map([...current].filter(([name]) => resolved.has(name)))
}

export function clearInjected(state: AgentState): void {
  state.injected?.()
  state.injected = undefined
  state.injectedNames = new Set()
  state.injectedTools = undefined
}

export function prepareStableState(runtime: Runtime, agent: Agent): AgentState {
  runtime.refreshSurface()
  const state = ensureState(runtime, agent)
  if (preparePtcRoot(runtime, state)) return state
  const currentOverrides = runtime.readSessionOverrides(agent).tools
  const patternsChanged = !samePatterns(state.patterns, runtime.config.alwaysVisible)
  const disabledChanged = !samePatterns(state.disabled, runtime.config.disabledTools)
  const overridesChanged = !sameOverrides(state.overrides, currentOverrides)
  const previousMembers = catalogMembers(state.catalog)
  if (patternsChanged || disabledChanged || overridesChanged) {
    state.patterns = [...runtime.config.alwaysVisible]
    state.disabled = [...runtime.config.disabledTools]
    if (overridesChanged) state.overrides = [...currentOverrides]
    if (patternsChanged) {
      state.stableNames = undefined
      state.stableCandidates = undefined
    }
    state.catalogDirty = true
  }
  // AgentToolRegistry can change one Agent's visible tools without emitting
  // tools/change (provider readiness is the common case). Compare the live
  // unrestricted view so the catalog and prompt cannot keep advertising a
  // tool that the host no longer resolves for this Agent.
  const visibilityChanged = !state.catalogDirty
    && state.visibleNames !== undefined
    && !sameMembers(state.visibleNames, currentVisibleNames(runtime, state))
  if (visibilityChanged) state.catalogDirty = true
  const rebuilt = state.catalogDirty
  if (rebuilt) rebuildStableCatalog(runtime, state)
  // Keep the frozen summary for a disabled-only edit while the family and
  // member set is unchanged; the summary advertises tool names, so a removed
  // member must disappear rather than remain a routing target.
  const membersChanged = !sameMembers(previousMembers, catalogMembers(state.catalog))
  if (patternsChanged || overridesChanged || ((disabledChanged || visibilityChanged) && membersChanged)) {
    state.capabilityText = undefined
  }
  if (rebuilt || state.restriction === undefined) {
    installStableRestriction(runtime, state)
  }
  syncInjected(runtime, state, rebuilt)
  return state
}

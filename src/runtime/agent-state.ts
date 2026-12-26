/**
 * Per-agent discovery state: creation, replay from the session log, and the
 * Skill-binding grant. The runtime object owns the maps; nothing here is
 * module-level mutable state.
 */

import { randomBytes } from 'node:crypto'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { buildCatalog } from '../catalog/build.js'
import {
  directCallableFromSearchValue,
  discoveredFromSearchValue,
  isRecord,
  nestedDispatch,
  skillNameFromArguments,
  textContentValue,
  toolResultContent,
} from '../protocol/events.js'
import type { Runtime } from './install.js'
import type { SessionToolOverride } from '../shared/session.js'
import type { ToolCatalog } from '../types/index.js'

export interface AgentState {
  readonly agent: Agent
  catalog: ToolCatalog
  readonly discovered: Set<string>
  /** Search-loaded schemas that direct mode may execute without a proxy. */
  readonly directCallable: Set<string>
  restriction: (() => void) | undefined
  /** Names admitted by the restriction the stable surface last installed. */
  restrictionAllow: readonly string[] | undefined
  /** Agent-visible names observed by the last catalog rebuild. */
  visibleNames: ReadonlySet<string> | undefined
  /** Disposer for the host-side hidden execution admission set. */
  injected: (() => void) | undefined
  /** Names the host reported as resolved into its hidden execution admission set. */
  injectedNames: ReadonlySet<string>
  /** Definitions the host currently holds for those names. */
  injectedTools: ReadonlyMap<string, ToolDefinition> | undefined
  stableNames: Set<string> | undefined
  /** Stable candidates frozen with the surface, before disabled names are removed. */
  stableCandidates: ReadonlySet<string> | undefined
  /** `alwaysVisible` the cached stable surface was derived from. */
  patterns: readonly string[]
  /** `disabledTools` the global cache and restriction were derived from. */
  disabled: readonly string[]
  /** Explicit choices for this session, cached from the session log. */
  overrides: readonly SessionToolOverride[]
  /** Effective disabled names: fixed and agent-scope names are excluded. */
  disabledNames: ReadonlySet<string>
  /** The selected root is a PTC registry, whose bindings are not enumerable through `ctx.tools`. */
  ptcRoot: boolean
  catalogDirty: boolean
  restored: boolean
  readonly guidance: Map<string, string>
  readonly skillGranted: Set<string>
  /** Per-agent nonce mixed into definition fingerprints; never rendered alone. */
  readonly markerSalt: string
  capabilityText: string | undefined
}

interface LoggedCall {
  readonly name: string
  readonly arguments: unknown
}

export function ensureState(runtime: Runtime, agent: Agent): AgentState {
  const existing = runtime.states.get(agent)
  if (existing !== undefined) return existing
  const created: AgentState = {
    agent,
    catalog: buildCatalog([], runtime.config.groups, runtime.config.charactersPerToken),
    discovered: new Set(),
    directCallable: new Set(),
    restriction: undefined,
    restrictionAllow: undefined,
    visibleNames: undefined,
    injected: undefined,
    injectedNames: new Set(),
    injectedTools: undefined,
    stableNames: undefined,
    stableCandidates: undefined,
    patterns: [...runtime.config.alwaysVisible],
    disabled: [...runtime.config.disabledTools],
    overrides: [...runtime.readSessionOverrides(agent).tools],
    disabledNames: new Set(),
    ptcRoot: false,
    catalogDirty: true,
    restored: false,
    guidance: new Map(),
    skillGranted: new Set(),
    markerSalt: randomBytes(6).toString('hex'),
    capabilityText: undefined,
  }
  runtime.states.set(agent, created)
  runtime.liveStates.add(created)
  return created
}

export function discoverGroups(state: AgentState, groups: readonly string[]): void {
  for (const groupId of groups) {
    const group = state.catalog.groups.get(groupId)
    if (group === undefined) continue
    for (const tool of group.tools) state.discovered.add(tool.name)
  }
}

export function applySkillBinding(
  runtime: Runtime,
  state: AgentState,
  argumentsValue: unknown,
): void {
  const skillName = skillNameFromArguments(argumentsValue)
  if (skillName === undefined) return
  const groups = runtime.skillBindings.get(skillName)
  if (groups === undefined) return
  runtime.discoverGroups(state, groups)
  for (const groupId of groups) {
    const group = state.catalog.groups.get(groupId)
    if (group === undefined) continue
    for (const tool of group.tools) state.skillGranted.add(tool.name)
  }
}

/**
 * Replay the session log into one agent's discovery state. Called once per
 * state, after the first catalog build.
 */
export function restoreFromEvents(runtime: Runtime, state: AgentState): void {
  const config = runtime.config
  const calls = new Map<string, LoggedCall>()
  for (const event of state.agent.session.snapshotEvents()) {
    if (event.type === 'tool/call') {
      calls.set(String(event.data.callId), {
        name: event.data.name,
        arguments: event.data.arguments,
      })
      continue
    }
    if (event.type === 'tool/result') {
      const result = toolResultContent(event.data.message)
      if (result === undefined || result.isError) continue
      const call = calls.get(result.callId)
      if (call === undefined) continue
      if (call.name === config.toolName) {
        const meta = isRecord(event.data.meta) ? event.data.meta : undefined
        const fromMeta = meta === undefined ? undefined : discoveredFromSearchValue(meta)
        for (const name of fromMeta ?? discoveredFromSearchValue(result.value) ?? []) {
          state.discovered.add(name)
        }
        const directFromMeta = meta === undefined ? undefined : directCallableFromSearchValue(meta)
        for (const name of directFromMeta ?? directCallableFromSearchValue(result.value) ?? []) {
          state.directCallable.add(name)
        }
      } else if (call.name === 'skill') {
        applySkillBinding(runtime, state, call.arguments)
      }
      continue
    }
    const nested = nestedDispatch(event)
    if (nested === undefined) continue
    if (nested.name === config.toolName) {
      // Nested dispatches carry the presentation meta, not the canonical
      // value, so the compact plain-text render cannot be parsed back.
      const meta = isRecord(nested.meta) ? nested.meta : undefined
      const value = textContentValue(nested.content)
      const fromMeta = meta === undefined ? undefined : discoveredFromSearchValue(meta)
      for (const name of fromMeta ?? discoveredFromSearchValue(value) ?? []) state.discovered.add(name)
      const directFromMeta = meta === undefined ? undefined : directCallableFromSearchValue(meta)
      for (const name of directFromMeta ?? directCallableFromSearchValue(value) ?? []) {
        state.directCallable.add(name)
      }
    } else if (nested.name === 'skill') {
      applySkillBinding(runtime, state, nested.arguments)
    }
  }
}

/**
 * Per-agent discovery state: creation, replay from the session log, and the
 * Skill-binding grant. The runtime object owns the maps; nothing here is
 * module-level mutable state.
 */

import { randomBytes } from 'node:crypto'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { buildCatalog } from '../catalog/build.js'
import {
  discoveredFromSearchValue,
  eventTurn,
  isRecord,
  nestedDispatch,
  skillNameFromArguments,
  snapshotFromSearchValue,
  statusFromSearchValue,
  textContentValue,
  toolResultContent,
} from '../protocol/events.js'
import { activateGroups, createProgressiveState, restoreSnapshot, touchTool } from './progressive.js'
import type { ProgressiveState } from './progressive.js'
import type { Runtime } from './install.js'
import type { SessionToolOverride } from '../shared/session.js'

export interface AgentState {
  readonly agent: Agent
  readonly progressive: ProgressiveState
  readonly discovered: Set<string>
  /** A status call listed the full catalog; grants dispatch only when configured. */
  catalogListed: boolean
  restriction: (() => void) | undefined
  restrictableNames: Set<string>
  eagerNames: Set<string>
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
  readonly turn: number
}

/** Latest turn recorded in the session log, or zero. */
export function latestTurn(agent: Agent): number {
  return agent.session.snapshotEvents().reduce(
    (maximum, event) => Math.max(maximum, eventTurn(event)),
    0,
  )
}

export function ensureState(runtime: Runtime, agent: Agent): AgentState {
  const existing = runtime.states.get(agent)
  if (existing !== undefined) return existing
  const created: AgentState = {
    agent,
    progressive: createProgressiveState(
      buildCatalog([], runtime.config.groups, runtime.config.charactersPerToken),
      latestTurn(agent),
    ),
    discovered: new Set(),
    catalogListed: false,
    restriction: undefined,
    restrictableNames: new Set(),
    eagerNames: new Set(),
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
    const group = state.progressive.catalog.groups.get(groupId)
    if (group === undefined) continue
    for (const tool of group.tools) state.discovered.add(tool.name)
  }
}

export function applySkillBinding(
  runtime: Runtime,
  state: AgentState,
  argumentsValue: unknown,
  turn: number,
): void {
  const skillName = skillNameFromArguments(argumentsValue)
  if (skillName === undefined) return
  const groups = runtime.skillBindings.get(skillName)
  if (groups === undefined) return
  if (runtime.config.mode === 'stable-proxy') {
    runtime.discoverGroups(state, groups)
    for (const groupId of groups) {
      const group = state.progressive.catalog.groups.get(groupId)
      if (group === undefined) continue
      for (const tool of group.tools) state.skillGranted.add(tool.name)
    }
  } else activateGroups(state.progressive, groups, turn, runtime.config)
}

/**
 * Replay the session log into one agent's discovery state. Called once per
 * state, after the first catalog build.
 */
export function restoreFromEvents(runtime: Runtime, state: AgentState): void {
  const config = runtime.config
  const calls = new Map<string, LoggedCall>()
  for (const event of state.agent.session.snapshotEvents()) {
    state.progressive.currentTurn = Math.max(state.progressive.currentTurn, eventTurn(event))
    if (event.type === 'tool/call') {
      calls.set(String(event.data.callId), {
        name: event.data.name,
        arguments: event.data.arguments,
        turn: event.data.turn,
      })
      continue
    }
    if (event.type === 'tool/result') {
      const result = toolResultContent(event.data.message)
      if (result === undefined || result.isError) continue
      const call = calls.get(result.callId)
      if (call === undefined) continue
      if (call.name === config.toolName) {
        if (config.mode === 'stable-proxy') {
          const meta = isRecord(event.data.meta) ? event.data.meta : undefined
          const fromMeta = meta === undefined ? undefined : discoveredFromSearchValue(meta)
          for (const name of fromMeta ?? discoveredFromSearchValue(result.value) ?? []) {
            state.discovered.add(name)
          }
          if (statusFromSearchValue(meta) || statusFromSearchValue(result.value)) {
            state.catalogListed = true
          }
        } else {
          const snapshot = isRecord(event.data.meta)
            ? snapshotFromSearchValue({ protocol: event.data.meta.protocol, state: event.data.meta.state })
            : undefined
          const fallback = snapshotFromSearchValue(result.value)
          if (snapshot !== undefined || fallback !== undefined) {
            restoreSnapshot(state.progressive, snapshot ?? fallback!)
          }
        }
      } else if (call.name === 'skill') {
        applySkillBinding(runtime, state, call.arguments, call.turn)
      } else if (config.mode === 'dynamic') {
        touchTool(state.progressive, call.name, call.turn)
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
      if (config.mode === 'stable-proxy') {
        const fromMeta = meta === undefined ? undefined : discoveredFromSearchValue(meta)
        for (const name of fromMeta ?? discoveredFromSearchValue(value) ?? []) state.discovered.add(name)
        if (statusFromSearchValue(meta) || statusFromSearchValue(value)) state.catalogListed = true
      } else {
        const snapshot = meta === undefined ? undefined : snapshotFromSearchValue({ protocol: meta.protocol, state: meta.state })
        const fallback = snapshotFromSearchValue(value)
        if (snapshot !== undefined || fallback !== undefined) restoreSnapshot(state.progressive, snapshot ?? fallback!)
      }
    } else if (nested.name === 'skill') {
      applySkillBinding(runtime, state, nested.arguments, eventTurn(event))
    } else if (config.mode === 'dynamic') {
      touchTool(state.progressive, nested.name, eventTurn(event))
    }
  }
}

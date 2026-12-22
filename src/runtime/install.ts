/**
 * Composition root: resolves the config, creates the runtime object every other
 * module receives, and wires the remote, tool registrations, and events.
 *
 * All mutable bookkeeping is a field of this object. The only module-level
 * mutable state in the plugin is the lazily resolved SDK renderer cache in
 * `prompt.ts` and the per-agent result stores in `result-budget.ts`.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { ToolExecutionToken } from '@deepseek-ai/dsh-tools'
import { ToolExecutionPipeline } from '@deepseek-ai/dsh-tools/pipeline'
import { samePatterns } from '../config/patterns.js'
import { liveValue, nonEmpty, resolveConfig, resolveDisabledTools, surfacePatterns } from '../config/resolve.js'
import type { Config } from '../config/schema.js'
import { provideCatalogRemote } from '../host/remote.js'
import { SessionOverrideStore, sessionOverridesProjection } from '../session/records.js'
import type { SessionToolOverrides } from '../shared/session.js'
import type { ResolvedConfig } from '../types/index.js'
import { applySkillBinding, discoverGroups } from './agent-state.js'
import type { AgentState } from './agent-state.js'
import { ancestorTool, globalTool } from './dispatch.js'
import { registerEvents } from './events.js'
import { registerTools } from './registration.js'
import { ownScopedNames } from './restriction.js'

export interface Runtime {
  readonly ctx: Context
  /** Mutable: refreshSurface replaces it when a volatile field changes. */
  config: ResolvedConfig
  /** Raw user config; the volatile surface fields are read from it. */
  readonly input: Config
  readonly states: WeakMap<Agent, AgentState>
  readonly liveStates: Set<AgentState>
  readonly skillBindings: ReadonlyMap<string, readonly string[]>
  readonly authorizedProxyParents: Set<ToolExecutionToken>
  readonly pendingCumulative: Map<string, { names: readonly string[]; omittedDefinitionTokens: number }>
  readonly dispatchContent: Map<ToolExecutionToken, ContentBlock[]>
  readonly pipeline: ToolExecutionPipeline
  restrictionMutationDepth: number
  readonly readPatterns: () => readonly string[]
  readonly readDisabledTools: () => readonly string[]
  readonly refreshSurface: () => void
  readonly currentConfig: () => ResolvedConfig
  readonly readSessionOverrides: (agent: Agent) => SessionToolOverrides
  readonly discoverGroups: (state: AgentState, groups: readonly string[]) => void
  readonly applySkillBinding: (state: AgentState, argumentsValue: unknown, turn: number) => void
}

export function install(ctx: Context, input: Config): void {
  const config = resolveConfig(input)
  const overrideStore = new SessionOverrideStore(ctx)
  const runtime: Runtime = {
    ctx,
    config,
    input,
    states: new WeakMap(),
    liveStates: new Set(),
    skillBindings: new Map(config.skillBindings.map(binding => [binding.skill, binding.groups] as const)),
    authorizedProxyParents: new Set(),
    pendingCumulative: new Map(),
    dispatchContent: new Map(),
    // Dispatch runs a deferred tool through the same ordered policy pipeline a
    // direct call uses. The registry fallback keeps catalog tools resolvable even
    // when the stable surface restricts them away from the model's view. Nested
    // targets are deferred tools outside the outer step's declarations, so the
    // source resolves them from the live registry instead of applying toolStep.
    pipeline: new ToolExecutionPipeline(ctx, {
      get: (name, scope, _toolStep) =>
        ctx.tools.get(name, scope) ?? ancestorTool(runtime, name, scope) ?? globalTool(runtime, name),
    }),
    restrictionMutationDepth: 0,
    readPatterns,
    readDisabledTools,
    refreshSurface,
    currentConfig,
    readSessionOverrides: agent => overrideStore.stateOf(agent.session),
    discoverGroups: (state, groups) => discoverGroups(state, groups),
    applySkillBinding: (state, argumentsValue, turn) => applySkillBinding(runtime, state, argumentsValue, turn),
  }

  // `alwaysVisible` is volatile: the config editor commits a new value into the
  // running fiber instead of restarting the plugin. Resolve it on read so the
  // next step, the management page, and autoload all see the same surface.
  function readPatterns(): readonly string[] {
    const raw = runtime.input === undefined
      ? undefined
      : liveValue(Reflect.get(runtime.input as object, 'alwaysVisible'))
    const explicit = Array.isArray(raw) ? raw as readonly string[] : undefined
    return surfacePatterns(explicit, runtime.config.profile)
      .map((pattern, index) => nonEmpty(pattern, `alwaysVisible[${index}]`))
  }

  function readDisabledTools(): readonly string[] {
    const raw = runtime.input === undefined
      ? undefined
      : liveValue(Reflect.get(runtime.input as object, 'disabledTools'))
    return resolveDisabledTools(raw)
  }

  function refreshSurface(): void {
    const nextPatterns = runtime.readPatterns()
    const nextDisabled = runtime.readDisabledTools()
    if (samePatterns(nextPatterns, runtime.config.alwaysVisible)
      && samePatterns(nextDisabled, runtime.config.disabledTools)) return
    runtime.config = { ...runtime.config, alwaysVisible: nextPatterns, disabledTools: nextDisabled }
  }

  function currentConfig(): ResolvedConfig {
    // A page read must not mutate the config a live assembly is using: report a
    // detached view, and let the next step's prepare apply the change.
    const nextPatterns = runtime.readPatterns()
    const nextDisabled = runtime.readDisabledTools()
    return samePatterns(nextPatterns, runtime.config.alwaysVisible)
      && samePatterns(nextDisabled, runtime.config.disabledTools)
      ? runtime.config
      : { ...runtime.config, alwaysVisible: nextPatterns, disabledTools: nextDisabled }
  }

  provideCatalogRemote(ctx, runtime.currentConfig, agent => ownScopedNames(runtime, agent), overrideStore)
  ctx.inject(['sessionProjections'], async (scope) => {
    await scope.sessionProjections.register(sessionOverridesProjection())
  })
  registerTools(runtime)
  registerEvents(runtime)
}

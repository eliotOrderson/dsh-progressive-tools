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
import { registerEvents } from './events.js'
import { applyHostPatch, type HostPatchResult } from './host-patch.js'
import { registerTools } from './registration.js'
import { ownScopedNames, resolveAgentTool } from './restriction.js'

type InjectedDisposer = (() => void) & { readonly resolved?: readonly string[] }

interface InjectableTools {
  setInjected?: (agent: Agent, names: readonly string[]) => InjectedDisposer
  stableDirectVersion?: number
}

interface ProfileContextLike {
  readonly installAnchor?: unknown
}

function profileInstallAnchor(ctx: Context): string | undefined {
  try {
    const get = (ctx as unknown as { get?: (name: string) => unknown }).get
    if (typeof get !== 'function') return undefined
    const profile = get.call(ctx, 'profileContext') as ProfileContextLike | undefined
    const anchor = profile?.installAnchor
    return typeof anchor === 'string' && anchor.length > 0 ? anchor : undefined
  } catch {
    return undefined
  }
}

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
  readonly pendingCumulative: Map<string, {
    names: readonly string[]
    directCallable?: readonly string[]
    omittedDefinitionTokens: number
  }>
  readonly dispatchContent: Map<ToolExecutionToken, ContentBlock[]>
  readonly pipeline: ToolExecutionPipeline
  restrictionMutationDepth: number
  readonly readPatterns: () => readonly string[]
  readonly readDisabledTools: () => readonly string[]
  readonly refreshSurface: () => void
  readonly currentConfig: () => ResolvedConfig
  readonly readSessionOverrides: (agent: Agent) => SessionToolOverrides
  readonly discoverGroups: (state: AgentState, groups: readonly string[]) => void
  readonly applySkillBinding: (state: AgentState, argumentsValue: unknown) => void
  readonly setInjected: ((agent: Agent, names: readonly string[]) => InjectedDisposer) | undefined
}

export function install(ctx: Context, input: Config): void {
  const config = resolveConfig(input)
  const tools = ctx.tools as unknown as InjectableTools
  const setInjected = tools.setInjected
  const hasCurrentAdmission = typeof setInjected === 'function' && tools.stableDirectVersion === 3
  if (config.mode.includes('native-call') && !hasCurrentAdmission) {
    if (config.autoPatchHost) {
      const installAnchor = profileInstallAnchor(ctx)
      let result: HostPatchResult
      try {
        result = applyHostPatch(installAnchor === undefined ? {} : { installAnchor })
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        ctx.logger.warn(`progressive-tools: automatic host patch failed: ${reason}`)
        throw new Error(
          `a mode set that includes native-call requires the current ToolsService.setInjected admission contract from the stable-direct host patch; automatic host patch failed: ${reason}`,
        )
      }
      throw new Error(result.changed
        ? `${result.migratedFrom === undefined
          ? 'Host patch applied'
          : 'Legacy host patch migrated and current host patch applied'} to ${result.host.toolsRoot}. Restart DSH to enable direct calls. Backup: ${result.backupRoot}.`
        : `Host patch is already applied at ${result.host.toolsRoot}, but this process does not expose the current ToolsService.setInjected admission contract. Restart DSH to enable direct calls.`)
    }
    throw new Error('a mode set that includes native-call requires the current ToolsService.setInjected admission contract from the stable-direct host patch')
  }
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
    // direct call uses. Nested targets are deferred tools outside the outer
    // step's declarations, so the source resolves them from the Agent's current
    // view instead of applying toolStep.
    pipeline: new ToolExecutionPipeline(ctx, {
      get: (name, scope, _toolStep) => scope === undefined
        ? ctx.tools.get(name)
        : resolveAgentTool(runtime, scope as Agent, name),
    }),
    restrictionMutationDepth: 0,
    readPatterns,
    readDisabledTools,
    refreshSurface,
    currentConfig,
    readSessionOverrides: agent => overrideStore.stateOf(agent.session),
    discoverGroups: (state, groups) => discoverGroups(state, groups),
    applySkillBinding: (state, argumentsValue) => applySkillBinding(runtime, state, argumentsValue),
    setInjected: typeof setInjected === 'function' ? setInjected.bind(ctx.tools) : undefined,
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

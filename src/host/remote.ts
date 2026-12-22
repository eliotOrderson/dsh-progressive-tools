/**
 * Host surface for the browser management page: the live tool inventory and
 * the writes the page performs.
 *
 * Tool switches change the plugin's own `alwaysVisible` and `disabledTools`
 * configuration through the profile's config editor. Both fields are volatile,
 * so the running plugin adopts the new surface without a restart, exactly like
 * a settings edit. The page never edits files or touches the registry directly.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { scopeChainOf } from '@deepseek-ai/dsh-scope'
import type { ResolvedConfig } from '../types/index.js'
import { buildCatalog } from '../catalog/build.js'
import { autoloadsSurface, baseSurfaceNames, fixedSurfaceNames, stableSurfaceNames } from '../config/surface.js'
import { SessionOverrideStore } from '../session/records.js'
import { classifyTools, type ToolGroupInfo } from '../shared/classify.js'
import { indexFromCatalog, type SearchCatalogIndex } from '../shared/search-catalog.js'
import { isSessionToolState, sameOverrides, withSessionTool, type SessionToolOverride, type SessionToolState } from '../shared/session.js'
import { resolveSessionSurface } from '../shared/session-surface.js'

export const CATALOG_REMOTE_NAMESPACE = 'progressiveTools'

/** SRC metadata key the Typert gateway reads from a Service prototype. */
const REMOTE_METHODS = '@deepseek-ai/dsh-typert-protocol/remote-methods'

/** One schema as the page lists it. */
export interface CatalogSchema {
  readonly name: string
  readonly description: string
  readonly parameters?: Readonly<Record<string, unknown>>
}

export interface CatalogToolEntry {
  readonly name: string
  readonly description: string
  /** Always on the surface regardless of `alwaysVisible` or `disabledTools`. */
  readonly fixed: boolean
  /** Why the row is fixed; inherited tools have none. */
  readonly fixedReason: 'plugin' | 'agent-scope' | null
  /** Directly available in this composition. */
  readonly enabled: boolean
  /** Hidden from the direct surface and the deferred catalog. */
  readonly disabled: boolean
  /** Group id assigned by the shared classifier; the page does not reclassify. */
  readonly group: string
}

export interface SessionCatalogToolEntry extends CatalogToolEntry {
  /** What the unchanged global configuration would choose for this tool. */
  readonly globalState: SessionToolState
  /** The effective state after this session's choices are applied. */
  readonly sessionState: SessionToolState
  /** Explicit choice stored for this session, or null when it inherits. */
  readonly override: SessionToolState | null
}

export interface SessionCatalogSnapshot {
  readonly sessionId: string
  readonly tools: readonly SessionCatalogToolEntry[]
  readonly groups: readonly ToolGroupInfo[]
  readonly patterns: readonly string[]
  readonly disabled: readonly string[]
  readonly autoload: boolean
  readonly overrides: readonly SessionToolOverride[]
  readonly revision: number | null
  readonly search: SearchCatalogIndex
}

export interface SessionCatalogRequest {
  readonly sessionId: string
}

export interface SessionToolWriteRequest {
  readonly sessionId: string
  readonly name: string
  /** Null restores inheritance for this tool. */
  readonly state: SessionToolState | null
}

export interface SessionToolWriteResult {
  readonly saved: true
  readonly revision: number | null
  readonly overrides: readonly SessionToolOverride[]
}

export interface CatalogSnapshot {
  readonly tools: readonly CatalogToolEntry[]
  /** Group metadata for every `group` id in `tools`. */
  readonly groups: readonly ToolGroupInfo[]
  /** The patterns the running composition resolves `alwaysVisible` to. */
  readonly patterns: readonly string[]
  /** Exact names removed from every model-facing path. */
  readonly disabled: readonly string[]
  /** Autoload, not `alwaysVisible`, supplies the remaining tools right now. */
  readonly autoload: boolean
  /** JSON-safe search index; the page ranks with the same engine as the session page. */
  readonly search: SearchCatalogIndex
}

interface ConfigEditorLike {
  edit(
    entry: unknown,
    change: (current: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void>
}

function sessionIdOf(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('sessionId must be a non-empty string')
  return value
}

function toolNameOf(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '' || value.includes('*')) {
    throw new Error('name must be an exact tool name')
  }
  return value
}

/**
 * Project the live registry into the page's groups.
 * `run_code` is the PTC transport, not a selectable tool.
 * @param schemas - every schema the composition exposes in any live scope.
 * @param config - the resolved composition config.
 * @returns sorted tool entries, their shared group metadata, the effective
 *   patterns, the autoload flag, and the search index.
 */
export function catalogSnapshot(
  schemas: readonly CatalogSchema[],
  config: ResolvedConfig,
  alwaysEnabled: ReadonlySet<string> = new Set(),
): CatalogSnapshot {
  const pluginFixed = fixedSurfaceNames(config)
  const fixed = new Set([...pluginFixed, ...alwaysEnabled])
  const disabled = new Set(config.disabledTools.filter(name => !fixed.has(name)))
  const enabled = stableSurfaceNames(schemas, config)
  const visible = schemas.filter(schema => schema.name !== 'run_code')
  const classified = classifyTools(visible.map(schema => schema.name))
  const tools = visible
    .map((schema): CatalogToolEntry => ({
      name: schema.name,
      description: schema.description,
      fixed: fixed.has(schema.name),
      fixedReason: pluginFixed.has(schema.name)
        ? 'plugin'
        : alwaysEnabled.has(schema.name) ? 'agent-scope' : null,
      enabled: !disabled.has(schema.name)
        && (enabled.has(schema.name) || alwaysEnabled.has(schema.name)),
      disabled: disabled.has(schema.name),
      group: classified.groupOf.get(schema.name) ?? 'plugin:other',
    }))
    .sort((left, right) => left.name.localeCompare(right.name))
  const searchCatalog = buildCatalog(
    visible.map(schema => ({
      name: schema.name,
      description: schema.description,
      parameters: schema.parameters ?? {},
    })),
    config.groups,
    config.charactersPerToken,
  )
  return {
    tools,
    groups: classified.groups,
    patterns: [...config.alwaysVisible],
    disabled: [...disabled].sort(),
    autoload: autoloadsSurface(schemas, config),
    search: indexFromCatalog(searchCatalog),
  }
}

function cleanList(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) throw new Error(`${field} must be an array`)
  const cleaned: string[] = []
  for (const entry of value) {
    if (typeof entry !== 'string') throw new Error(`each ${field} entry must be a string`)
    const trimmed = entry.trim()
    if (trimmed === '') throw new Error(`${field} must not contain empty entries`)
    if (!cleaned.includes(trimmed)) cleaned.push(trimmed)
  }
  if (cleaned.length > 1024) throw new Error(`${field} must not exceed 1024 entries`)
  return cleaned
}

export class ProgressiveToolsCatalog {
  constructor(
    private readonly ctx: Context,
    private readonly config: () => ResolvedConfig,
    private readonly entry: unknown,
    private readonly ownNames: ((agent: Agent) => ReadonlySet<string>) | undefined = undefined,
    private readonly overrideStore: SessionOverrideStore | undefined = undefined,
  ) {}

  private readonly sessionWrites = new Map<string, Promise<void>>()

  /**
   * Every tool a live agent can reach. An agent preset registers its tool
   * plugins in the preset scope, an ancestor of the agent scope, so the global
   * registry does not list them. Every scope in each live agent's chain is
   * unioned in by name; querying an ancestor scope also bypasses the
   * restriction this plugin installs on the agent scope itself.
   */
  private schemas(): CatalogSchema[] {
    const byName = new Map<string, CatalogSchema>()
    for (const schema of this.ctx.tools.getAll()) byName.set(schema.name, schema)
    const agents = this.ctx.get('agents') as { list?: () => Agent[] } | undefined
    const list = agents !== undefined && typeof agents.list === 'function' ? agents.list() : []
    for (const agent of list) {
      for (const scope of scopeChainOf(agent)) {
        for (const schema of this.ctx.tools.getAll(scope)) byName.set(schema.name, schema)
      }
    }
    return [...byName.values()]
  }

  /** Agent-scope tools that no restriction can hide, so they stay direct. */
  private alwaysEnabledNames(): ReadonlySet<string> {
    const names = new Set<string>()
    const ownNames = this.ownNames
    const agents = this.ctx.get('agents') as { list?: () => Agent[] } | undefined
    if (ownNames === undefined || agents === undefined || typeof agents.list !== 'function') return names
    for (const agent of agents.list()) {
      for (const name of ownNames(agent)) names.add(name)
    }
    return names
  }

  /** Tools the current composition can expose and the patterns it runs with. */
  catalog(): CatalogSnapshot {
    return catalogSnapshot(this.schemas(), this.config(), this.alwaysEnabledNames())
  }

  /** Every tool a selected agent can reach, including preset/ancestor scopes. */
  private schemasForAgent(agent: Agent): CatalogSchema[] {
    const byName = new Map<string, CatalogSchema>()
    for (const schema of this.ctx.tools.getAll()) byName.set(schema.name, schema)
    for (const scope of scopeChainOf(agent)) {
      for (const schema of this.ctx.tools.getAll(scope)) byName.set(schema.name, schema)
    }
    return [...byName.values()]
  }

  private requireStore(): SessionOverrideStore {
    if (this.overrideStore === undefined) throw new Error('Session tool configuration is unavailable in this profile')
    return this.overrideStore
  }

  /** Resolve a Session through the normal controller when no Agent is live yet. */
  private async resolveAgent(sessionId: string): Promise<Agent> {
    const live = (this.ctx.get('agents') as { get?: (id: string) => Agent | undefined } | undefined)?.get?.(sessionId)
    if (live !== undefined) return live
    const controller = this.ctx.get('sessionController') as {
      resolveAgent?: (id: string) => Promise<{ agent?: Agent; error?: { message?: string } }>
    } | undefined
    if (controller === undefined || typeof controller.resolveAgent !== 'function') {
      throw new Error(`session ${JSON.stringify(sessionId)} is not available`)
    }
    const result = await controller.resolveAgent(sessionId)
    if (result.agent !== undefined) return result.agent
    throw new Error(result.error?.message ?? `session ${JSON.stringify(sessionId)} could not be resolved`)
  }

  /**
   * Project one session's reachable tools. The global surface is recomputed
   * from the live config on every read; only names with an explicit choice
   * detach from it.
   */
  sessionCatalogFor(agent: Agent): SessionCatalogSnapshot {
    const config = this.config()
    const store = this.requireStore()
    const schemas = this.schemasForAgent(agent)
    const visible = schemas.filter(schema => schema.name !== 'run_code')
    const own = this.ownNames?.(agent) ?? new Set<string>()
    const pluginFixed = fixedSurfaceNames(config)
    const fixed = new Set([...pluginFixed, ...own])
    const globalDisabled = new Set(config.disabledTools.filter(name => !fixed.has(name)))
    const base = baseSurfaceNames(visible, config)
    for (const name of fixed) base.add(name)
    const state = store.stateOf(agent.session)
    const surface = resolveSessionSurface(
      visible.map(schema => ({
        name: schema.name,
        fixed: fixed.has(schema.name),
        autoloadable: true,
      })),
      base,
      globalDisabled,
      state.tools,
    )
    const classified = classifyTools(visible.map(schema => schema.name))
    const available = new Set(visible.map(schema => schema.name))
    const choices = new Map(state.tools.map(choice => [choice.name, choice.state] as const))
    const tools = visible
      .map((schema): SessionCatalogToolEntry => {
        const isFixed = fixed.has(schema.name)
        const globalState: SessionToolState = isFixed
          ? 'enabled'
          : globalDisabled.has(schema.name) ? 'disabled' : base.has(schema.name) ? 'enabled' : 'pending'
        const sessionState: SessionToolState = isFixed
          ? 'enabled'
          : surface.disabled.has(schema.name) ? 'disabled' : surface.enabled.has(schema.name) ? 'enabled' : 'pending'
        return {
          name: schema.name,
          description: schema.description,
          fixed: isFixed,
          fixedReason: pluginFixed.has(schema.name)
            ? 'plugin'
            : own.has(schema.name) ? 'agent-scope' : null,
          enabled: sessionState === 'enabled',
          disabled: sessionState === 'disabled',
          group: classified.groupOf.get(schema.name) ?? 'plugin:other',
          globalState,
          sessionState,
          override: isFixed ? null : choices.get(schema.name) ?? null,
        }
      })
      .sort((left, right) => left.name.localeCompare(right.name))
    const searchCatalog = buildCatalog(
      visible.map(schema => ({
        name: schema.name,
        description: schema.description,
        parameters: schema.parameters ?? {},
      })),
      config.groups,
      config.charactersPerToken,
    )
    return {
      sessionId: String(agent.session.id),
      tools,
      groups: classified.groups,
      patterns: [...config.alwaysVisible],
      disabled: [...surface.disabled].filter(name => !fixed.has(name) && available.has(name)).sort(),
      autoload: config.mode === 'stable-proxy' && autoloadsSurface(visible, config),
      overrides: state.tools,
      revision: state.revision,
      search: indexFromCatalog(searchCatalog),
    }
  }

  /** Read one session's reachable tools and its stored choices. */
  async sessionCatalog(sessionId: string): Promise<SessionCatalogSnapshot> {
    const id = sessionIdOf(sessionId)
    const agent = await this.resolveAgent(id)
    return this.sessionCatalogFor(agent)
  }

  private serialize<T>(sessionId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.sessionWrites.get(sessionId) ?? Promise.resolve()
    const current = previous.catch(() => undefined).then(operation)
    const settled = current.then(() => undefined, () => undefined)
    this.sessionWrites.set(sessionId, settled)
    void settled.then(() => {
      if (this.sessionWrites.get(sessionId) === settled) this.sessionWrites.delete(sessionId)
    })
    return current
  }

  /**
   * Change one tool's session choice. The operation is applied to the latest
   * committed choices inside a per-session queue, so concurrent edits to other
   * tools compose instead of overwriting each other.
   */
  async setSessionTool(sessionId: string, name: string, state: SessionToolState | null): Promise<SessionToolWriteResult> {
    const id = sessionIdOf(sessionId)
    const toolName = toolNameOf(name)
    if (state !== null && !isSessionToolState(state)) throw new Error('state must be enabled, pending, disabled, or null')
    return await this.serialize(id, async () => {
      const agent = await this.resolveAgent(id)
      const store = this.requireStore()
      const config = this.config()
      const visible = this.schemasForAgent(agent).filter(schema => schema.name !== 'run_code')
      const own = this.ownNames?.(agent) ?? new Set<string>()
      const fixed = new Set([...fixedSurfaceNames(config), ...own])
      if (toolName === 'run_code' || !visible.some(schema => schema.name === toolName)) {
        throw new Error(`tool ${JSON.stringify(toolName)} is not available in this session`)
      }
      if (fixed.has(toolName)) {
        throw new Error(`tool ${JSON.stringify(toolName)} is fixed and cannot be changed for a session`)
      }
      const current = store.stateOf(agent.session)
      const next = withSessionTool(current.tools, toolName, state)
      if (sameOverrides(current.tools, next)) {
        return { saved: true, revision: current.revision, overrides: current.tools }
      }
      const stored = store.append(agent.session, next)
      return { saved: true, revision: stored.revision, overrides: stored.tools }
    })
  }

  /** Remove every explicit choice, including choices for tools not currently offered. */
  async clearSessionTools(sessionId: string): Promise<SessionToolWriteResult> {
    const id = sessionIdOf(sessionId)
    return await this.serialize(id, async () => {
      const agent = await this.resolveAgent(id)
      const store = this.requireStore()
      const current = store.stateOf(agent.session)
      if (current.tools.length === 0) {
        return { saved: true, revision: current.revision, overrides: current.tools }
      }
      const stored = store.append(agent.session, [])
      return { saved: true, revision: stored.revision, overrides: stored.tools }
    })
  }

  /**
   * Persist the page's next surface. The volatile field commits into the
   * running fiber, so the next step and the next catalog read observe it.
   * @param patterns - exact tool names or `*` patterns for `alwaysVisible`.
   * @returns the accepted, de-duplicated patterns.
   */
  async setVisible(patterns: string[]): Promise<{ saved: true; patterns: string[] }> {
    const cleaned = cleanList(patterns, 'patterns')
    const editor = this.ctx.get('configEditor') as ConfigEditorLike | undefined
    if (editor === undefined || this.entry === undefined) {
      throw new Error('Configuration cannot be saved in this profile')
    }
    await editor.edit(this.entry, current => ({ ...current, alwaysVisible: cleaned }))
    return { saved: true, patterns: cleaned }
  }

  /**
   * Persist both surface lists in one edit. Fixed plugin tools and live
   * agent-scope tools are filtered out of the actionable list: neither can be
   * fully hidden. Entries already stored for those ignored names are preserved
   * so a save for one agent cannot re-enable a tool for another agent.
   * @param visible - exact tool names or `*` patterns for `alwaysVisible`.
   * @param disabled - exact names removed from every model-facing path.
   * @returns the accepted, de-duplicated actionable lists.
   */
  async setTools(
    visible: string[],
    disabled: string[],
  ): Promise<{ saved: true; patterns: string[]; disabled: string[] }> {
    const cleanedVisible = cleanList(visible, 'visible')
    const fixed = fixedSurfaceNames(this.config())
    const own = this.alwaysEnabledNames()
    const requestedDisabled = cleanList(disabled, 'disabled')
    if (requestedDisabled.some(name => name.includes('*'))) {
      throw new Error('disabled names must be exact tool names')
    }
    const cleanedDisabled = requestedDisabled
      .filter(name => name !== 'run_code' && !fixed.has(name) && !own.has(name))
    const patterns = cleanedVisible.filter(pattern => !cleanedDisabled.includes(pattern))
    const editor = this.ctx.get('configEditor') as ConfigEditorLike | undefined
    if (editor === undefined || this.entry === undefined) {
      throw new Error('Configuration cannot be saved in this profile')
    }
    await editor.edit(this.entry, current => {
      const stored = Array.isArray(current.disabledTools) ? current.disabledTools : []
      const preserved = stored.filter((name): name is string =>
        typeof name === 'string'
        && (name === 'run_code' || fixed.has(name) || own.has(name)))
      return {
        ...current,
        alwaysVisible: patterns,
        disabledTools: [...new Set([...cleanedDisabled, ...preserved])],
      }
    })
    return { saved: true, patterns, disabled: cleanedDisabled }
  }
}

/**
 * Provide the catalog Remote the page calls.
 *
 * The gateway discovers this hand-written binding through its SRC fallback, so
 * the plugin needs no generated artifact and no runtime dependency on the
 * protocol package.
 * @param ctx - plugin context that owns the service.
 * @param config - reads the resolved config the catalog reports; volatile
 *   fields are re-read on every call so the page never shows a stale surface.
 */
export function provideCatalogRemote(
  ctx: Context,
  config: () => ResolvedConfig,
  ownNames?: (agent: Agent) => ReadonlySet<string>,
  overrideStore?: SessionOverrideStore,
): void {
  Object.defineProperty(ProgressiveToolsCatalog.prototype, REMOTE_METHODS, {
    value: Object.freeze({
      version: 1,
      methods: Object.freeze([
        Object.freeze({ method: 'catalog', invocation: Object.freeze({ kind: 'direct' }) }),
        Object.freeze({ method: 'setVisible', invocation: Object.freeze({ kind: 'direct' }) }),
        Object.freeze({ method: 'setTools', invocation: Object.freeze({ kind: 'direct' }) }),
        Object.freeze({ method: 'sessionCatalog', invocation: Object.freeze({ kind: 'direct' }) }),
        Object.freeze({ method: 'setSessionTool', invocation: Object.freeze({ kind: 'direct' }) }),
        Object.freeze({ method: 'clearSessionTools', invocation: Object.freeze({ kind: 'direct' }) }),
      ]),
    }),
    enumerable: false,
    configurable: true,
    writable: false,
  })
  const entry: unknown = Reflect.get(ctx.fiber as object, 'entry')
  const remote = new ProgressiveToolsCatalog(ctx, config, entry, ownNames, overrideStore)
  Reflect.set(remote, 'typertRemote', Object.freeze({
    service: remote,
    serviceKey: CATALOG_REMOTE_NAMESPACE,
    namespace: CATALOG_REMOTE_NAMESPACE,
  }))
  ctx.provide(CATALOG_REMOTE_NAMESPACE, remote)
}

/**
 * Prompt assembly helpers: the frozen capability summary, deferred guidance
 * folding, and the SDK renderer section. The system prompt text lives here too
 * so the event wiring stays mechanical.
 */

import { createRequire } from 'node:module'
import type { JsonSchemaNode } from '@deepseek-ai/dsh-tools'
import type { ResolvedConfig, ToolCatalog, ToolSchemaView } from '../types/index.js'
import type { AgentState } from './agent-state.js'

interface ToolSdkSchema extends ToolSchemaView {
  readonly output: JsonSchemaNode
}

type SdkProgramFormat = 'function-body' | 'repl' | 'script' | 'scoped-repl'

interface SdkRenderers {
  readonly renderToolsSdk: (schemas: readonly ToolSdkSchema[], programFormat?: SdkProgramFormat) => string
}

// 0.2.1-rc.3 moved the SDK renderers out of dsh-tools into the PTC executor
// package, which a native-tool profile does not mount. Resolve lazily so the
// plugin still loads without it and simply leaves the SDK section untouched.
let sdkRenderers: SdkRenderers | undefined

function sdkRenderersOf(): SdkRenderers | undefined {
  if (sdkRenderers !== undefined) return sdkRenderers
  try {
    const load = createRequire(import.meta.url)
    const loaded = load('@deepseek-ai/dsh-tool-registry-ptc') as Partial<SdkRenderers>
    if (typeof loaded.renderToolsSdk !== 'function') return undefined
    sdkRenderers = { renderToolsSdk: loaded.renderToolsSdk }
    return sdkRenderers
  } catch {
    return undefined
  }
}

export function shapeSdkSection(
  state: AgentState,
  visibleNames: ReadonlySet<string>,
  text: string,
): string {
  const schemas: ToolSdkSchema[] = []
  for (const name of [...visibleNames].sort()) {
    if (name === 'run_code') continue
    const definition = state.agent.ctx.tools.get(name, state.agent)
    if (definition === undefined) continue
    schemas.push({
      name: definition.name,
      description: definition.description,
      parameters: definition.parameters,
      output: definition.output.schema,
    })
  }
  const renderers = sdkRenderersOf()
  if (renderers === undefined) return text
  if (schemas.length === 0) return text
  const ctx = state.agent.ctx as unknown as { get?: (name: string) => unknown }
  const runtime = typeof ctx.get === 'function' ? ctx.get('ptcRuntime') : undefined
  const format = typeof runtime === 'object' && runtime !== null
    ? Reflect.get(runtime, 'programFormat')
    : undefined
  const programFormat = format === 'function-body'
    || format === 'repl'
    || format === 'script'
    || format === 'scoped-repl'
    ? format
    : undefined
  return renderers.renderToolsSdk(schemas, programFormat)
}

function exactGuidanceForDeferredTool(sectionName: string, deferredNames: ReadonlySet<string>): boolean {
  if (!sectionName.startsWith('tool:') || sectionName === 'tools:sdk' || sectionName === 'tools:code-only') {
    return false
  }
  const suffix = sectionName.slice('tool:'.length)
  for (const name of deferredNames) {
    if (suffix === name || suffix.startsWith(`${name}:`)) return true
  }
  return false
}

export function deferredToolForSection(sectionName: string, deferredNames: ReadonlySet<string>): string | undefined {
  if (!exactGuidanceForDeferredTool(sectionName, deferredNames)) return undefined
  const suffix = sectionName.slice('tool:'.length)
  for (const name of deferredNames) {
    if (suffix === name || suffix.startsWith(`${name}:`)) return name
  }
  return undefined
}

/**
 * The frozen list of deferred families. Members are deliberately absent: the
 * model must search to load a definition.
 */
export function capabilitySummary(catalog: ToolCatalog, maxCharacters: number): string {
  const lines = [...catalog.groups.values()]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map(group => `${group.id}: ${group.description}`)
  const text = lines.length === 0
    ? 'Deferred capability classes: none registered.'
    : `Deferred capability classes (members are not listed; search to load a definition):\n${lines.join('\n')}`
  if (text.length <= maxCharacters) return text
  return `${text.slice(0, Math.max(0, maxCharacters - 1))}…`
}

/** The discovery paragraph registered on the stable surface. */
export function discoverySectionText(config: ResolvedConfig): string {
  const skillFamilies = config.skillBindings.map(binding => `${binding.skill}: ${binding.groups.join(', ')}`).join('; ')
  return `Only the common tools are listed initially. Inspect the deferred catalog before answering or acting when a request is unclear, uses an unfamiliar term, or refers to a system, service, device, host, account, repository, database, app, or other resource that no visible tool covers: call ${config.toolName} with the request's own nouns, then call ${config.dispatchToolName} with the exact name in its "tool" field and schema-valid arguments. If you are unsure whether a capability exists, search for it before answering. Search before guessing, before answering that you lack the capability, and before asking the user to install or enable a tool. ${config.familyDiscovery === 'family' ? 'One search also exposes the whole family: dispatch a listed sibling directly; when its schema is not in the result, search its exact name first. ' : ''}Tool names mentioned elsewhere in this prompt, in a Skill, or in an error message must be discovered the same way before dispatch; do not search a name you invented just to confirm it exists. Search before declaring a needed capability class unavailable; if the first query matches nothing, retry once with a short English equivalent. Use action "status" to browse the complete deferred catalog. A program result from ${config.dispatchToolName} is { protocol, tool, value }; value is the target canonical value. Skill bindings supply the call contract for their families${skillFamilies === '' ? ' (none configured)' : `: ${skillFamilies}`}.`
}

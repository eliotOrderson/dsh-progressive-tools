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

const CAPABILITY_HEADER = 'Deferred capability classes (member tools listed; search to load a definition):'
const CAPABILITY_ID_HEADER = 'Deferred capability classes (member tools omitted to fit the budget; search to load definitions):'

/**
 * The frozen list of deferred families with their member tool names. Names are
 * the cheap routing signal; full definitions stay on demand via search. A
 * single-member family whose id already names its only tool is listed bare,
 * since repeating it adds nothing. When the budget is tight, whole class lines
 * degrade to ids and then drop with a count; a name is never cut in half.
 */
export function capabilitySummary(catalog: ToolCatalog, maxCharacters: number): string {
  const groups = [...catalog.groups.values()].sort((left, right) => left.id.localeCompare(right.id))
  if (groups.length === 0) {
    const empty = 'Deferred capability classes: none registered.'
    return empty.length <= maxCharacters ? empty : '…'
  }
  const fullLines = groups.map(group => {
    const names = group.tools.map(tool => tool.name).sort((left, right) => left.localeCompare(right))
    const leaf = group.id.slice(group.id.lastIndexOf(':') + 1)
    const members = names.length === 1 && (names[0] === group.id || names[0] === leaf)
      ? ''
      : `: ${names.join(', ')}`
    return `${group.id}${members}`
  })
  const full = [CAPABILITY_HEADER, ...fullLines].join('\n')
  if (full.length <= maxCharacters) return full

  const idLines = groups.map(group => group.id)
  const ids = [CAPABILITY_ID_HEADER, ...idLines].join('\n')
  if (ids.length <= maxCharacters) return ids
  for (let kept = idLines.length - 1; kept >= 0; kept--) {
    const omitted = idLines.length - kept
    const marker = `… ${omitted} more ${omitted === 1 ? 'class' : 'classes'} omitted`
    const candidate = [CAPABILITY_ID_HEADER, ...idLines.slice(0, kept), marker].join('\n')
    if (candidate.length <= maxCharacters) return candidate
  }
  return '…'
}

/**
 * The native-call deferred name list. Names are the cheap routing inventory;
 * full definitions stay on demand. Truncation keeps whole names and reports
 * how many were hidden.
 */
export function deferredToolsSection(
  catalog: ToolCatalog,
  maxCharacters: number,
  toolName: string,
): string {
  const names = [...catalog.tools.keys()].sort((left, right) => left.localeCompare(right))
  if (names.length === 0) return ''
  const header = `The following deferred tools are available via ${toolName}. Their schemas are NOT loaded. Use ${toolName} with the tool's exact name to load its schema before calling it. The tools are:`
  const footer = 'When the step in front of you is one that an entry in this list is made for, and that tool is not loaded yet, load it as your next step. That holds even if you could do the step another way, with a general tool or in a plain-text reply. Loading runs nothing: it brings the tool\'s definition into the conversation, and you choose how to do the step once you have read it.'
  const full = [header, ...names].join('\n')
  if (full.length <= maxCharacters) return [full, '', footer].join('\n')

  for (let kept = names.length - 1; kept >= 0; kept -= 1) {
    const omitted = names.length - kept
    const note = `This list is shortened to save room: ${omitted} deferred tools are not shown. This list does not show all that you can do.`
    const candidate = [header, ...names.slice(0, kept), note].join('\n')
    if (candidate.length <= maxCharacters) return [candidate, '', footer].join('\n')
  }
  return '…'
}

/** The discovery paragraph registered on the stable surface. */
export function discoverySectionText(config: ResolvedConfig): string {
  const skillFamilies = config.skillBindings.map(binding => `${binding.skill}: ${binding.groups.join(', ')}`).join('; ')
  const direct = config.mode.includes('native-call')
  const callPath = direct
    ? `When a search returns a full definition, call that tool directly on the next step; if a direct call is unavailable, dispatch the same exact name and arguments with ${config.dispatchToolName}. Do not probe or substitute bash or another general tool.`
    : `Dispatch the exact match with ${config.dispatchToolName}. Do not probe or substitute bash or another general tool.`
  const discovery = config.requireDiscovery
    ? `Names from the deferred list, a Skill, or an error message must still be discovered before calling or dispatching; do not search a name you invented just to confirm it exists.`
    : direct
      ? `A direct call still requires a loaded definition; ${config.dispatchToolName} may target a cataloged name without prior discovery. Do not search a name you invented just to confirm it exists.`
      : `${config.dispatchToolName} may target a cataloged name without prior discovery. Do not search a name you invented just to confirm it exists.`
  return `Only the common tools are callable initially. Deferred tools are listed by name below; a missing entry is not proof that a capability is unavailable.

Use ${config.toolName} when the request names an unfamiliar resource or needs a capability outside the visible tools. Use the deferred tool's exact name when the list names it; otherwise use task-oriented keywords from the request. A search result loads definitions into the conversation; it does not run the target tool. ${callPath} Search before guessing, before saying a capability is missing or must be installed, and before declaring a capability class unavailable. ${discovery}

Skill bindings supply the call contract for their families${skillFamilies === '' ? ' (none configured)' : `: ${skillFamilies}`}.`
}

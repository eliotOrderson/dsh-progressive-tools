/** Effective tool states: global direct/disabled sets with session choices on top. */

import type { SurfaceTool } from './surface.js'
import { choiceOf, type SessionToolOverride, type SessionToolState } from './session.js'

export interface SessionSurface {
  readonly enabled: Set<string>
  readonly disabled: Set<string>
}

/**
 * Overlay explicit per-session choices on the already resolved global surface.
 * Fixed tools and the program transport stay outside the tri-state policy.
 */
export function resolveSessionSurface(
  tools: readonly SurfaceTool[],
  baseEnabled: ReadonlySet<string>,
  baseDisabled: ReadonlySet<string>,
  overrides: readonly SessionToolOverride[],
): SessionSurface {
  const enabled = new Set(baseEnabled)
  const disabled = new Set(baseDisabled)
  const choices = new Map(overrides.map(override => [override.name, override.state] as const))
  for (const tool of tools) {
    if (tool.name === 'run_code') continue
    if (tool.fixed) {
      enabled.add(tool.name)
      disabled.delete(tool.name)
      continue
    }
    const choice = choices.get(tool.name)
    if (choice === undefined) continue
    if (choice === 'disabled') {
      enabled.delete(tool.name)
      disabled.add(tool.name)
      continue
    }
    disabled.delete(tool.name)
    if (choice === 'enabled') enabled.add(tool.name)
    else enabled.delete(tool.name)
  }
  return { enabled, disabled }
}

export function effectiveToolState(
  name: string,
  surface: SessionSurface,
): SessionToolState {
  if (surface.disabled.has(name)) return 'disabled'
  return surface.enabled.has(name) ? 'enabled' : 'pending'
}

export interface SessionViewTool {
  readonly name: string
  readonly fixed: boolean
  readonly globalState: SessionToolState
  readonly sessionState?: SessionToolState
  readonly override?: SessionToolState | null
  readonly enabled?: boolean
  readonly disabled?: boolean
}

/** Recompute effective states for a page that already holds the global baseline. */
export function withSessionStates<T extends SessionViewTool>(
  tools: readonly T[],
  overrides: readonly SessionToolOverride[],
): (T & { readonly sessionState: SessionToolState; readonly override: SessionToolState | null; readonly enabled: boolean; readonly disabled: boolean })[] {
  return tools.map((tool) => {
    const choice = tool.fixed ? undefined : choiceOf(overrides, tool.name)
    const sessionState: SessionToolState = tool.fixed ? 'enabled' : choice ?? tool.globalState
    return {
      ...tool,
      sessionState,
      override: tool.fixed ? null : choice ?? null,
      enabled: sessionState === 'enabled',
      disabled: sessionState === 'disabled',
    }
  })
}

import type { AgentState } from './agent-state.js'

export type ToolTarget =
  | 'disabled'
  | 'stable-visible'
  | 'stable-hidden'
  | 'deferred'
  | 'unavailable'
  | 'unknown'

/**
 * One classification for the guard, the dispatcher, and the injected set. The
 * same Agent-visible state must not be read differently by separate routes:
 * a stable name hidden by provider readiness is unavailable even when it
 * remains in the frozen stable set.
 */
export function classifyToolTarget(state: AgentState, name: string): ToolTarget {
  if (state.disabledNames.has(name)) return 'disabled'
  if (state.stableNames?.has(name)) {
    return state.visibleNames?.has(name) === true ? 'stable-visible' : 'stable-hidden'
  }
  if (state.catalog.tools.has(name)) return 'deferred'
  if (state.directCallable.has(name) || state.skillGranted.has(name) || state.discovered.has(name)) {
    return 'unavailable'
  }
  return 'unknown'
}

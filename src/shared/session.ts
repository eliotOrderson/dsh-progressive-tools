/** Per-session tool choices shared by the Host, the page, and session records. */

export const SESSION_TOOL_STATES = ['enabled', 'pending', 'disabled'] as const
export const SESSION_OVERRIDES_PROJECTION_KEY = 'progressiveToolOverrides'

export type SessionToolState = (typeof SESSION_TOOL_STATES)[number]

export interface SessionToolOverride {
  readonly name: string
  readonly state: SessionToolState
}

export interface SessionToolOverrides {
  /** Sequence number of the last applied record, or null before the first one. */
  readonly revision: number | null
  readonly tools: readonly SessionToolOverride[]
}

export const EMPTY_SESSION_OVERRIDES: SessionToolOverrides = Object.freeze({
  revision: null,
  tools: Object.freeze([]),
})

export function isSessionToolState(value: unknown): value is SessionToolState {
  return value === 'enabled' || value === 'pending' || value === 'disabled'
}

/**
 * Canonicalize a complete choice list. Duplicate names keep their last choice
 * so a malformed append still describes one deterministic state.
 */
export function canonicalOverrides(
  tools: readonly SessionToolOverride[],
): SessionToolOverride[] {
  const byName = new Map<string, SessionToolState>()
  for (const tool of tools) {
    if (typeof tool.name !== 'string' || tool.name === '' || tool.name.includes('*')) continue
    if (!isSessionToolState(tool.state)) continue
    byName.set(tool.name, tool.state)
  }
  return [...byName.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, state]) => ({ name, state }))
}

/** Replace one tool's choice, or remove it when state is null. */
export function withSessionTool(
  tools: readonly SessionToolOverride[],
  name: string,
  state: SessionToolState | null,
): SessionToolOverride[] {
  const byName = new Map(tools.map(tool => [tool.name, tool.state] as const))
  if (state === null) byName.delete(name)
  else byName.set(name, state)
  return canonicalOverrides([...byName].map(([tool, choice]) => ({ name: tool, state: choice })))
}

export function choiceOf(
  tools: readonly SessionToolOverride[],
  name: string,
): SessionToolState | undefined {
  return tools.find(tool => tool.name === name)?.state
}

export function sameOverrides(
  left: readonly SessionToolOverride[],
  right: readonly SessionToolOverride[],
): boolean {
  return left.length === right.length
    && left.every((tool, index) => tool.name === right[index]?.name && tool.state === right[index]?.state)
}

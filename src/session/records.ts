/** Durable per-session tool choices and their client-visible projection. */

import type { Context } from '@deepseek-ai/cordis'
import {
  type PluginRecord,
  type Session,
  type SessionEvent,
  type SessionSeq,
} from '@deepseek-ai/dsh-session'
import { appendPluginRecord, pluginRecordOf } from '@deepseek-ai/dsh-session-store'
import type { ProjectionDefinition, SessionProjectionSummaryExcluded } from '@deepseek-ai/dsh-session-projection'
import {
  canonicalOverrides,
  EMPTY_SESSION_OVERRIDES,
  sameOverrides,
  SESSION_OVERRIDES_PROJECTION_KEY,
  isSessionToolState,
  type SessionToolOverride,
  type SessionToolOverrides,
} from '../shared/session.js'

export const SESSION_OVERRIDES_RECORD = 'plugin:dsh-progressive-tools/session-tools'
export const SESSION_OVERRIDES_PROJECTION = SESSION_OVERRIDES_PROJECTION_KEY

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseTools(value: unknown): SessionToolOverride[] | undefined {
  if (!Array.isArray(value)) return undefined
  const tools: SessionToolOverride[] = []
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.name !== 'string' || entry.name.length === 0
      || !isSessionToolState(entry.state)) return undefined
    tools.push({ name: entry.name, state: entry.state })
  }
  return canonicalOverrides(tools)
}

// The projection contract types stateSchema as a Zod schema, but the registry only calls parse().
// Implement that seam directly so the package keeps its host-only runtime dependency set.
type OverrideSchema = ProjectionDefinition<typeof SESSION_OVERRIDES_PROJECTION, SessionToolOverrides>['stateSchema']

const stateSchema = {
  parse(value: unknown): SessionToolOverrides {
    if (!isRecord(value)) throw new Error('invalid session tool projection')
    const revision = value.revision
    if (revision !== null && (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)) {
      throw new Error('invalid session tool projection revision')
    }
    const tools = parseTools(value.tools)
    if (tools === undefined) throw new Error('invalid session tool projection choices')
    return { revision, tools }
  },
} as OverrideSchema

declare module '@deepseek-ai/dsh-session' {
  interface PluginRecordMap {
    'plugin:dsh-progressive-tools/session-tools': {
      readonly version: 1
      readonly tools: readonly SessionToolOverride[]
    }
  }
}

declare module '@deepseek-ai/dsh-session-projection' {
  interface SessionProjectionMap {
    progressiveToolOverrides: SessionProjectionSummaryExcluded<SessionToolOverrides>
  }
}

function recordData(tools: readonly SessionToolOverride[]): {
  readonly version: 1
  readonly tools: readonly SessionToolOverride[]
} {
  return { version: 1, tools: tools.map(tool => ({ name: tool.name, state: tool.state })) }
}

/** Validate one record and return its canonical choices, or undefined when it is not ours. */
export function parseOverrideRecord(record: PluginRecord): SessionToolOverride[] | undefined {
  if (record.type !== SESSION_OVERRIDES_RECORD || !isRecord(record.data) || record.data.version !== 1) return undefined
  return parseTools(record.data.tools)
}

export function foldOverrideEvent(
  state: SessionToolOverrides,
  event: SessionEvent,
): SessionToolOverrides {
  const record = pluginRecordOf(event)
  if (record === undefined) return state
  const tools = parseOverrideRecord(record)
  if (tools === undefined) return state
  if (sameOverrides(state.tools, tools) && state.revision !== record.seq) {
    return { revision: Number(record.seq), tools }
  }
  if (sameOverrides(state.tools, tools)) return state
  return { revision: Number(record.seq), tools }
}

export function foldSessionOverrides(session: Session): SessionToolOverrides {
  let state = EMPTY_SESSION_OVERRIDES
  for (const event of session.snapshotEvents()) state = foldOverrideEvent(state, event)
  return state
}

export function appendSessionToolChoices(
  session: Session,
  tools: readonly SessionToolOverride[],
): SessionSeq {
  return appendPluginRecord(session, SESSION_OVERRIDES_RECORD, recordData(tools))
}

/**
 * The runtime's cheap view of the committed choices. It folds a session once,
 * then follows committed events, so each prepared step does not rescan the log.
 */
export class SessionOverrideStore {
  private readonly states = new WeakMap<Session, SessionToolOverrides>()

  constructor(ctx: Context) {
    ctx.on('session/event', (session, event) => {
      const state = this.states.get(session)
      if (state === undefined) return
      const next = foldOverrideEvent(state, event)
      if (next !== state) this.states.set(session, next)
    })
  }

  stateOf(session: Session): SessionToolOverrides {
    const existing = this.states.get(session)
    if (existing !== undefined) return existing
    const state = foldSessionOverrides(session)
    this.states.set(session, state)
    return state
  }

  /** Append a complete next state after the caller has validated it. */
  append(session: Session, tools: readonly SessionToolOverride[]): SessionToolOverrides {
    const seq = appendSessionToolChoices(session, tools)
    const next: SessionToolOverrides = { revision: Number(seq), tools }
    this.states.set(session, next)
    return next
  }
}

export function sessionOverridesProjection(): ProjectionDefinition<
  typeof SESSION_OVERRIDES_PROJECTION,
  SessionToolOverrides
> & { wire: NonNullable<ProjectionDefinition<typeof SESSION_OVERRIDES_PROJECTION, SessionToolOverrides>['wire']> } {
  return {
    key: SESSION_OVERRIDES_PROJECTION,
    stateVersion: 1,
    stateSchema,
    init: () => EMPTY_SESSION_OVERRIDES,
    apply: foldOverrideEvent,
    wire: {
      viewSchema: stateSchema,
      view: state => state,
      summary: false,
    },
  }
}

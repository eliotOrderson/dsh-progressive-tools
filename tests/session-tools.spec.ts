import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { emitAgentEvent } from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createUserMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import { createScope } from '@deepseek-ai/dsh-scope'
import type { Scope } from '@deepseek-ai/dsh-scope'
import SessionStore, { appendPluginRecord, Session, SessionId } from '@deepseek-ai/dsh-session'
import SessionProjection from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'
import * as NativeExecutor from '@deepseek-ai/dsh-tool-executor-native'
import * as ProgressiveTools from '../src/index.js'
import { buildCatalog } from '../src/catalog/build.js'
import { searchTools } from '../src/catalog/search.js'
import { resolveConfig } from '../src/config/resolve.js'
import { ProgressiveToolsCatalog } from '../src/host/remote.js'
import {
  appendSessionToolChoices,
  foldSessionOverrides,
  SessionOverrideStore,
  SESSION_OVERRIDES_RECORD,
  sessionOverridesProjection,
} from '../src/session/records.js'
import { catalogFromIndex, indexFromCatalog } from '../src/shared/search-catalog.js'
import { withSessionTool } from '../src/shared/session.js'
import { resolveSessionSurface, withSessionStates } from '../src/shared/session-surface.js'
import { executeOne } from './support/execute-one.js'

const signal = new AbortController().signal

function fixtureTool(name: string) {
  return defineTool({
    name,
    description: `${name} fixture`,
    parameters: {},
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    execute: async () => `ran:${name}`,
  })
}

function schema(name: string, description = `${name} fixture`) {
  return { name, description, parameters: {} }
}

describe('session tool rules', () => {
  const tools = [
    { name: 'fixed', fixed: true, autoloadable: true },
    { name: 'read', fixed: false, autoloadable: true },
    { name: 'bash', fixed: false, autoloadable: true },
    { name: 'web', fixed: false, autoloadable: true },
    { name: 'run_code', fixed: false, autoloadable: false },
  ]

  it('inherits the global surface and overlays only explicit choices', () => {
    const surface = resolveSessionSurface(
      tools,
      new Set(['fixed', 'read']),
      new Set(['web']),
      [
        { name: 'bash', state: 'enabled' },
        { name: 'read', state: 'pending' },
        { name: 'web', state: 'pending' },
        { name: 'fixed', state: 'disabled' },
        { name: 'run_code', state: 'disabled' },
      ],
    )
    expect([...surface.enabled].sort()).toEqual(['bash', 'fixed'])
    expect([...surface.disabled].sort()).toEqual([])
    expect(surface.enabled.has('run_code')).toBe(false)
  })

  it('can enable a globally disabled tool and reject a fixed tool choice', () => {
    const surface = resolveSessionSurface(
      tools,
      new Set(['fixed']),
      new Set(['web']),
      [{ name: 'web', state: 'enabled' }],
    )
    expect(surface.enabled.has('web')).toBe(true)
    expect(surface.disabled.has('web')).toBe(false)
  })

  it('recomputes page states from global state and the live choice list', () => {
    const entries = [
      { name: 'read', fixed: false, globalState: 'enabled' as const },
      { name: 'web', fixed: false, globalState: 'disabled' as const },
      { name: 'fixed', fixed: true, globalState: 'enabled' as const },
    ]
    const view = withSessionStates(entries, [
      { name: 'read', state: 'pending' },
      { name: 'web', state: 'enabled' },
      { name: 'fixed', state: 'disabled' },
    ])
    expect(view.map(tool => [tool.name, tool.sessionState, tool.override])).toEqual([
      ['read', 'pending', 'pending'],
      ['web', 'enabled', 'enabled'],
      ['fixed', 'enabled', null],
    ])
  })

  it('canonicalizes whole choice lists', () => {
    const first = withSessionTool([], 'web', 'enabled')
    const second = withSessionTool(first, 'read', 'disabled')
    expect(second).toEqual([
      { name: 'read', state: 'disabled' },
      { name: 'web', state: 'enabled' },
    ])
    expect(withSessionTool(second, 'read', null)).toEqual([{ name: 'web', state: 'enabled' }])
  })
})

describe('browser search index', () => {
  it('ranks the hydrated catalog exactly like the host catalog', () => {
    const config = resolveConfig({
      groups: [
        { id: 'browser', include: ['browser_*'], aliases: ['web'], description: 'Browser tools' },
        { id: 'database', include: ['db_*'], aliases: ['sql'], description: 'Database tools' },
      ],
    })
    const catalog = buildCatalog([
      schema('browser_open', 'Open a page in the browser'),
      schema('browser_click', 'Click an element on a page'),
      schema('db_query', 'Run a SQL query'),
      schema('read', 'Read a file'),
    ], config.groups, config.charactersPerToken)
    const direct = searchTools(catalog, 'browser navigation', 50).map(match => match.name)
    const hydrated = searchTools(catalogFromIndex(indexFromCatalog(catalog)), 'browser navigation', 50)
      .map(match => match.name)
    expect(hydrated).toEqual(direct)
  })
})

describe('session choice records', () => {
  it('folds complete records with the last valid choice winning', () => {
    const session = Session.create(SessionId('choice-records'))
    const store = new SessionOverrideStore(new Context())
    expect(store.stateOf(session).tools).toEqual([])
    store.append(session, [{ name: 'web', state: 'enabled' }, { name: 'read', state: 'pending' }])
    store.append(session, [{ name: 'read', state: 'disabled' }])
    expect(foldSessionOverrides(session).tools).toEqual([{ name: 'read', state: 'disabled' }])
    expect(store.stateOf(session).tools).toEqual([{ name: 'read', state: 'disabled' }])
    store.append(session, [])
    expect(store.stateOf(session).tools).toEqual([])
  })

  it('ignores unknown versions and malformed records without losing prior choices', () => {
    const session = Session.create(SessionId('bad-choice-records'))
    appendSessionToolChoices(session, [{ name: 'read', state: 'enabled' }])
    appendPluginRecord(session, SESSION_OVERRIDES_RECORD, {
      version: 2,
      tools: [{ name: 'web', state: 'disabled' }],
    } as never)
    appendPluginRecord(session, SESSION_OVERRIDES_RECORD, {
      version: 1,
      tools: [{ name: 'web', state: 'bogus' }],
    } as never)
    appendPluginRecord(session, SESSION_OVERRIDES_RECORD, {
      version: 1,
      tools: [{ name: 'read', state: 'enabled' }, { name: 'web', state: 'disabled' }],
    } as never)
    expect(foldSessionOverrides(session).tools).toEqual([
      { name: 'read', state: 'enabled' },
      { name: 'web', state: 'disabled' },
    ])
  })

  it('ships a client-visible projection that updates with records', async () => {
    const ctx = new Context()
    await ctx.plugin(SessionProjection)
    const handle = await ctx.sessionProjections.register(sessionOverridesProjection())
    const session = Session.create(SessionId('projected-choices'))
    expect(handle.stateOf(session)).toEqual({ revision: null, tools: [] })
    appendSessionToolChoices(session, [{ name: 'web', state: 'disabled' }])
    expect(handle.stateOf(session).tools).toEqual([{ name: 'web', state: 'disabled' }])
    const snapshot = ctx.sessionProjections.snapshot(session)
    expect(snapshot.values.progressiveToolOverrides).toEqual(handle.stateOf(session))
  })

  it('validates persisted projection states', () => {
    const schema = sessionOverridesProjection().stateSchema
    expect(schema.parse({ revision: 4, tools: [{ name: 'read', state: 'pending' }] })).toEqual({
      revision: 4,
      tools: [{ name: 'read', state: 'pending' }],
    })
    expect(schema.parse({ revision: null, tools: [] })).toEqual({ revision: null, tools: [] })
    expect(() => schema.parse({ revision: -1, tools: [] })).toThrow()
    expect(() => schema.parse({ revision: 1, tools: [{ name: 'read', state: 'other' }] })).toThrow()
    expect(() => schema.parse({ revision: 1 })).toThrow()
  })

})

async function scopedAgent(ctx: Context, session: Session, ownName = 'own_tool'): Promise<Agent> {
  const agent = {} as Agent
  let scope: Scope | undefined
  await ctx.plugin(Object.assign((inner: Context) => {
    scope = createScope(inner, agent)
    scope.ctx.tools.register(fixtureTool(ownName))
  }, { inject: ['tools'] }))
  if (scope === undefined) throw new Error('agent scope missing')
  Object.assign(agent, { id: session.id, session, ctx: scope.ctx })
  return agent
}

async function setupRemote() {
  const ctx = new Context()
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(ToolRuntime)
  for (const name of ['read', 'bash', 'web', 'browser_open', 'browser_click']) {
    ctx.tools.register(fixtureTool(name))
  }
  const sessionA = Session.create(SessionId('remote-a'))
  const sessionB = Session.create(SessionId('remote-b'))
  const agentA = await scopedAgent(ctx, sessionA)
  const agentB = await scopedAgent(ctx, sessionB)
  const agents = new Map<string, Agent>([[agentA.id, agentA], [agentB.id, agentB]])
  ctx.provide('agents', { list: () => [...agents.values()], get: (id: string) => agents.get(id) })
  const store = new SessionOverrideStore(ctx)
  const ownNames = new Map<Agent, Set<string>>([
    [agentA, new Set(['own_tool'])],
    [agentB, new Set(['own_tool'])],
  ])
  const config = resolveConfig({
    alwaysVisible: ['read'],
    disabledTools: ['web'],
    groups: [{ id: 'browser', include: ['browser_*'], description: 'Browser tools' }],
  })
  const remote = new ProgressiveToolsCatalog(
    ctx,
    () => config,
    { id: 'dsh-progressive-tools' },
    agent => ownNames.get(agent) ?? new Set(),
    store,
  )
  return { ctx, remote, agentA, agentB, sessionA, sessionB, store, config }
}

describe('session tool Remote', () => {
  it('projects each session independently and exposes the global baseline', async () => {
    const { remote } = await setupRemote()
    const snap = await remote.sessionCatalog('remote-a')
    const states = Object.fromEntries(snap.tools.map(tool => [tool.name, [tool.globalState, tool.sessionState]]))
    expect(states).toEqual({
      bash: ['pending', 'pending'],
      browser_click: ['pending', 'pending'],
      browser_open: ['pending', 'pending'],
      own_tool: ['enabled', 'enabled'],
      read: ['enabled', 'enabled'],
      web: ['disabled', 'disabled'],
    })
    expect(snap.tools.find(tool => tool.name === 'own_tool')).toMatchObject({
      fixed: true,
      fixedReason: 'agent-scope',
      override: null,
    })
    expect(snap.search.tools.map(tool => tool.name)).toContain('web')
  })

  it('changes one tool per call, rejects fixed and unknown tools, and clears all', async () => {
    const { remote, sessionA, store } = await setupRemote()
    await remote.setSessionTool('remote-a', 'web', 'enabled')
    await remote.setSessionTool('remote-a', 'read', 'pending')
    await remote.setSessionTool('remote-a', 'bash', 'disabled')
    let snap = await remote.sessionCatalog('remote-a')
    expect(snap.tools.find(tool => tool.name === 'web')?.sessionState).toBe('enabled')
    expect(snap.tools.find(tool => tool.name === 'read')?.sessionState).toBe('pending')
    expect(snap.tools.find(tool => tool.name === 'bash')?.sessionState).toBe('disabled')
    expect(store.stateOf(sessionA).tools).toEqual([
      { name: 'bash', state: 'disabled' },
      { name: 'read', state: 'pending' },
      { name: 'web', state: 'enabled' },
    ])
    await expect(remote.setSessionTool('remote-a', 'own_tool', 'disabled'))
      .rejects.toThrow(/fixed/)
    await expect(remote.setSessionTool('remote-a', 'run_code', 'disabled'))
      .rejects.toThrow(/not available/)
    await expect(remote.setSessionTool('remote-a', 'missing', 'disabled'))
      .rejects.toThrow(/not available/)
    await expect(remote.setSessionTool('remote-a', 'read', 'invalid' as never))
      .rejects.toThrow(/state must be/)
    expect(store.stateOf(sessionA).tools).toHaveLength(3)
    await remote.clearSessionTools('remote-a')
    snap = await remote.sessionCatalog('remote-a')
    expect(snap.overrides).toEqual([])
    expect(snap.tools.find(tool => tool.name === 'bash')?.sessionState).toBe('pending')
  })

  it('serializes concurrent tool edits without losing either choice', async () => {
    const { remote, sessionA, store } = await setupRemote()
    await Promise.all([
      remote.setSessionTool('remote-a', 'bash', 'enabled'),
      remote.setSessionTool('remote-a', 'web', 'enabled'),
      remote.setSessionTool('remote-a', 'browser_click', 'disabled'),
    ])
    expect(store.stateOf(sessionA).tools).toEqual([
      { name: 'bash', state: 'enabled' },
      { name: 'browser_click', state: 'disabled' },
      { name: 'web', state: 'enabled' },
    ])
    // Another session is untouched by those choices.
    const other = await remote.sessionCatalog('remote-b')
    expect(other.overrides).toEqual([])
    expect(other.tools.find(tool => tool.name === 'web')?.sessionState).toBe('disabled')
    expect(other.tools.find(tool => tool.name === 'bash')?.sessionState).toBe('pending')
  })

  it('ignores a stored choice for a fixed tool and keeps it available', async () => {
    const { remote, sessionA, store } = await setupRemote()
    store.append(sessionA, [{ name: 'own_tool', state: 'disabled' }])
    const snap = await remote.sessionCatalog('remote-a')
    expect(snap.tools.find(tool => tool.name === 'own_tool')).toMatchObject({
      fixed: true,
      sessionState: 'enabled',
      override: null,
    })
    expect(snap.overrides).toEqual([{ name: 'own_tool', state: 'disabled' }])
    await remote.clearSessionTools('remote-a')
    expect(store.stateOf(sessionA).tools).toEqual([])
  })

  it('reports an unavailable session instead of writing to it', async () => {
    const { remote } = await setupRemote()
    await expect(remote.sessionCatalog('missing')).rejects.toThrow(/not available/)
    await expect(remote.setSessionTool('missing', 'read', 'pending')).rejects.toThrow(/not available/)
  })
})

function writeVolatile(ref: object, value: unknown): void {
  const key = Object.getOwnPropertySymbols(ref).find(symbol => symbol.description === 'cosmokit.volatile.write')
  if (key === undefined) throw new Error('volatile write method missing')
  Reflect.apply(Reflect.get(ref, key) as (value: unknown) => void, ref, [value])
}

async function setupRuntime(overrides: Record<string, unknown> = {}) {
  const ctx = new Context()
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeExecutor)
  for (const name of ['read', 'write', 'bash', 'web', 'browser_open', 'browser_click', 'db_query']) {
    ctx.tools.register(fixtureTool(name))
  }
  let alwaysVisibleRef: object | undefined
  let disabledRef: object | undefined
  const pluginObject = {
    ...ProgressiveTools,
    apply(inner: Context, config: never) {
      alwaysVisibleRef = Reflect.get(config as object, 'alwaysVisible') as object
      disabledRef = Reflect.get(config as object, 'disabledTools') as object
      return ProgressiveTools.apply(inner, config)
    },
  }
  const input = {
    alwaysVisible: ['read'],
    disabledTools: ['web'],
    groups: [
      { id: 'browser', include: ['browser_*'], description: 'Browser tools' },
      { id: 'database', include: ['db_*'], description: 'Database tools' },
    ],
    ...overrides,
  }
  const plugin = await ctx.plugin(pluginObject, input)
  const makeAgent = async (id: string) => {
    const session = Session.create(SessionId(id))
    const agent = {} as Agent
    let scope: Scope | undefined
    await ctx.plugin(Object.assign((inner: Context) => {
      scope = createScope(inner, agent)
      scope.ctx.tools.register(fixtureTool('own_tool'))
    }, { inject: ['tools', 'systemPrompt'] }))
    if (scope === undefined) throw new Error('agent scope missing')
    Object.assign(agent, { id: session.id, session, ctx: scope.ctx })
    emitAgentEvent(ctx, agent, 'agent/created', { source: 'startup' })
    return agent
  }
  const agentA = await makeAgent('runtime-a')
  const agentB = await makeAgent('runtime-b')
  const agents = new Map<string, Agent>([[agentA.id, agentA], [agentB.id, agentB]])
  ctx.provide('agents', { list: () => [...agents.values()], get: (id: string) => agents.get(id) })
  const remote = (ctx as unknown as { get(name: string): ProgressiveToolsCatalog }).get('progressiveTools')
  return { ctx, remote, agentA, agentB, alwaysVisibleRef, disabledRef, plugin, pluginObject, input }
}

async function assembleTools(ctx: Context, agent: Agent): Promise<string[]> {
  emitAgentEvent(ctx, agent, 'agent/inbox/claimed', {
    message: createUserMessage({ content: [{ type: 'text', text: 'prepare' }], source: { kind: 'user' } }),
    turn: 1,
  })
  const assembled = await ctx.systemPrompt.assemble({ scope: agent, agent, signal })
  return assembled.tools.map(tool => tool.name).sort()
}

function searchMatches(result: { value?: unknown }): string[] {
  const value = result.value as { matches?: { name: string }[] } | undefined
  return value?.matches?.map(match => match.name) ?? []
}

async function call(ctx: Context, agent: Agent, name: string, argumentsValue: unknown, id: string) {
  return executeOne(ctx, {
    signal,
    callId: ToolCallId(id),
    name,
    arguments: argumentsValue,
    agent,
  })
}

describe('session tool runtime', () => {
  it('gives two agents different direct and deferred tools in the same composition', async () => {
    const { ctx, remote, agentA, agentB } = await setupRuntime()
    await remote.setSessionTool(agentA.id, 'read', 'pending')
    await remote.setSessionTool(agentA.id, 'bash', 'enabled')
    await remote.setSessionTool(agentA.id, 'web', 'enabled')
    await remote.setSessionTool(agentA.id, 'browser_click', 'disabled')
    const a = await assembleTools(ctx, agentA)
    const b = await assembleTools(ctx, agentB)
    expect(a).toContain('bash')
    expect(a).toContain('web')
    expect(a).toContain('own_tool')
    expect(a).toContain('tool_search')
    expect(a).not.toContain('read')
    expect(a).not.toContain('browser_click')
    expect(a).not.toContain('browser_open')
    expect(b).toContain('read')
    expect(b).toContain('own_tool')
    expect(b).not.toContain('web')
    expect(b).not.toContain('bash')
    expect(b).not.toContain('browser_click')

    const searchA = await call(ctx, agentA, 'tool_search', { query: 'browser navigation' }, 'search-a')
    expect(searchMatches(searchA)).toContain('browser_open')
    expect(searchMatches(searchA)).not.toContain('browser_click')
    const searchB = await call(ctx, agentB, 'tool_search', { query: 'browser navigation' }, 'search-b')
    expect(searchMatches(searchB)).toEqual(expect.arrayContaining(['browser_open', 'browser_click']))
    expect(searchMatches(searchB)).not.toContain('web')
  })

  it('enforces direct, deferred, and disabled calls against the session policy', async () => {
    const { ctx, remote, agentA, agentB } = await setupRuntime()
    await remote.setSessionTool(agentA.id, 'read', 'pending')
    await remote.setSessionTool(agentA.id, 'web', 'enabled')
    await remote.setSessionTool(agentA.id, 'browser_click', 'disabled')
    await assembleTools(ctx, agentA)
    await assembleTools(ctx, agentB)
    expect((await call(ctx, agentA, 'web', {}, 'direct-web')).isError).toBe(false)
    expect((await call(ctx, agentA, 'read', {}, 'deferred-read')).isError).toBe(true)
    expect((await call(ctx, agentA, 'browser_click', {}, 'disabled-click')).isError).toBe(true)
    expect((await call(ctx, agentB, 'read', {}, 'direct-read')).isError).toBe(false)
    expect((await call(ctx, agentB, 'web', {}, 'disabled-web')).isError).toBe(true)
  })

  it('applies a later save on the next preparation and leaves the other agent alone', async () => {
    const { ctx, remote, agentA, agentB } = await setupRuntime()
    expect(await assembleTools(ctx, agentA)).not.toContain('web')
    await remote.setSessionTool(agentA.id, 'web', 'enabled')
    expect(await assembleTools(ctx, agentA)).toContain('web')
    await remote.setSessionTool(agentA.id, 'web', 'pending')
    await remote.setSessionTool(agentA.id, 'bash', 'pending')
    const a = await assembleTools(ctx, agentA)
    expect(a).not.toContain('web')
    expect(a).not.toContain('bash')
    const b = await assembleTools(ctx, agentB)
    expect(b).not.toContain('web')
    expect(b).toContain('read')
  })

  it('keeps choices inert while unloaded and reapplies them after remount', async () => {
    const { ctx, remote, agentA, plugin, pluginObject, input } = await setupRuntime()
    await remote.setSessionTool(agentA.id, 'web', 'enabled')
    expect(await assembleTools(ctx, agentA)).toContain('web')
    await plugin.dispose()
    expect(await assembleTools(ctx, agentA)).toEqual(expect.arrayContaining(['web', 'browser_open', 'read', 'own_tool']))
    await ctx.plugin(pluginObject, input)
    const restored = await assembleTools(ctx, agentA)
    expect(restored).toContain('web')
    expect(restored).toContain('read')
    expect(restored).not.toContain('browser_open')
  })
})

async function waitFor(check: () => boolean, timeout = 1000): Promise<void> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('condition was not reached')
}

describe('session tool policy across configurations', () => {
  it('lets inherited tools follow a live global change while keeping an explicit override', async () => {
    const { ctx, remote, agentA, agentB, alwaysVisibleRef } = await setupRuntime()
    await remote.setSessionTool(agentA.id, 'db_query', 'pending')
    expect(await assembleTools(ctx, agentA)).not.toContain('db_query')
    expect(await assembleTools(ctx, agentB)).not.toContain('db_query')
    if (alwaysVisibleRef === undefined) throw new Error('volatile config reference missing')
    writeVolatile(alwaysVisibleRef, ['read', 'db_query'])
    const a = await assembleTools(ctx, agentA)
    const b = await assembleTools(ctx, agentB)
    expect(b).toContain('db_query')
    expect(a).not.toContain('db_query')
    expect(a).toContain('read')
  })

  it('applies the same session policy in dynamic mode', async () => {
    const { ctx, remote, agentA, agentB } = await setupRuntime({ mode: 'dynamic' })
    await remote.setSessionTool(agentA.id, 'read', 'pending')
    await remote.setSessionTool(agentA.id, 'web', 'enabled')
    await remote.setSessionTool(agentA.id, 'browser_click', 'disabled')
    const a = await assembleTools(ctx, agentA)
    const b = await assembleTools(ctx, agentB)
    expect(a).toContain('web')
    expect(a).toContain('tool_search')
    expect(a).toContain('own_tool')
    expect(a).not.toContain('read')
    expect(a).not.toContain('browser_click')
    expect(b).toContain('read')
    expect(b).not.toContain('web')
  })

  it('carries choices through copied fork events', async () => {
    const { remote, agentA } = await setupRuntime()
    await remote.setSessionTool(agentA.id, 'bash', 'enabled')
    const forked = Session.create(SessionId('forked-runtime'), agentA.session.snapshotEvents())
    expect(foldSessionOverrides(forked).tools).toEqual([{ name: 'bash', state: 'enabled' }])
    const fresh = new SessionOverrideStore(new Context())
    expect(fresh.stateOf(forked).tools).toEqual([{ name: 'bash', state: 'enabled' }])
  })
})

describe('plugin projection registration', () => {
  it('publishes session choices through the session projection registry', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjection)
    const plugin = await ctx.plugin(ProgressiveTools, {})
    const session = ctx.sessions.create(SessionId('projection-plugin'))
    let registered = false
    await waitFor(() => {
      registered = ctx.sessionProjections.snapshot(session).values.progressiveToolOverrides !== undefined
      return registered
    })
    expect(registered).toBe(true)
    appendSessionToolChoices(session, [{ name: 'read', state: 'pending' }])
    await waitFor(() => ctx.sessionProjections.snapshot(session).values.progressiveToolOverrides?.tools.length === 1)
    expect(ctx.sessionProjections.snapshot(session).values.progressiveToolOverrides).toEqual({
      revision: 0,
      tools: [{ name: 'read', state: 'pending' }],
    })
    await plugin.dispose()
    await waitFor(() => ctx.sessionProjections.snapshot(session).values.progressiveToolOverrides === undefined)
    expect(foldSessionOverrides(session).tools).toEqual([{ name: 'read', state: 'pending' }])
    await ctx.plugin(ProgressiveTools, {})
    await waitFor(() => ctx.sessionProjections.snapshot(session).values.progressiveToolOverrides?.tools.length === 1)
  })

  it('lets a session defer a tool that global autoload would place on the surface', async () => {
    const { ctx, remote, agentA, agentB } = await setupRuntime({ autoloadMaxTools: 20 })
    await remote.setSessionTool(agentA.id, 'read', 'pending')
    const a = await assembleTools(ctx, agentA)
    const b = await assembleTools(ctx, agentB)
    expect(b).toContain('read')
    expect(b).toContain('bash')
    expect(a).not.toContain('read')
    expect(a).toContain('bash')
    const search = await call(ctx, agentA, 'tool_search', { query: 'read files' }, 'autoload-search')
    expect(searchMatches(search)).toContain('read')
  })

})

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { agentEvents, emitAgentEvent } from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { AttachmentId } from '@deepseek-ai/dsh-attachment'
import { HarnessError, ToolCallId, createToolResultMessage } from '@deepseek-ai/dsh-llm'
import { createScope } from '@deepseek-ai/dsh-scope'
import type { Scope } from '@deepseek-ai/dsh-scope'
import { SessionId, type Session } from '@deepseek-ai/dsh-session'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { createTestSession } from './support/session.js'
import { mountCore } from './support/runtime.js'
import { defineTool } from '@deepseek-ai/dsh-tools'
import * as ProgressiveTools from '../src/index.js'
import { DEFAULT_ALWAYS_VISIBLE, DEFAULT_CAPABILITY_SUMMARY_CHARACTERS } from '../src/config/defaults.js'
import type { Config as ProgressiveConfig } from '../src/index.js'
import { executeOne } from './support/execute-one.js'

const signal = new AbortController().signal

function appendSessionEvent(session: Session, type: string, data: Record<string, unknown>): void {
  (session.append as unknown as (kind: string, value: Record<string, unknown>) => void)(type, data)
}

function nestedDispatchEvents(session: Session): { type: string; data: Record<string, unknown> }[] {
  return (session.snapshotEvents() as unknown as { type: string; data: Record<string, unknown> }[])
    .filter(event => event.type === 'tool/ptc-dispatch-start' || event.type === 'tool/ptc-dispatch')
}

function replayNestedSession(session: Session, legacy: boolean): Session {
  const events = session.snapshotEvents().map(event => {
    const record = event as unknown as { type: string } & Record<string, unknown>
    return legacy && record.type === 'tool/ptc-dispatch'
      ? { ...record, type: 'tool/code-dispatch', ignorable: true } as unknown as SessionEvent
      : event
  })
  return createTestSession(session.id, events)
}
function writeVolatile(ref: object, value: unknown): void {
  const key = Object.getOwnPropertySymbols(ref).find(symbol => symbol.description === 'cosmokit.volatile.write')
  if (key === undefined) throw new Error('volatile write method missing')
  Reflect.apply(Reflect.get(ref, key) as (value: unknown) => void, ref, [value])
}

function tool(name: string) {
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

async function setup(
  session: Session = createTestSession(SessionId('progressive-agent')),
  overrides: ProgressiveConfig = {},
  capture?: (config: ProgressiveConfig) => void,
  beforeAgent?: (ctx: Context) => void,
) {
  const ctx = new Context()
  await mountCore(ctx)
  for (const name of ['browser_open', 'browser_click', 'db_query', 'skill', 'ask_user_question']) {
    ctx.tools.register(tool(name))
  }
  const plugin = ctx.plugin(capture === undefined
    ? ProgressiveTools
    : {
        ...ProgressiveTools,
        apply(inner: Context, config: never) {
          capture(config as ProgressiveConfig)
          return ProgressiveTools.apply(inner, config)
        },
      }, {
    groups: [
      { id: 'browser', include: ['browser_*'], description: 'Browser tools' },
      { id: 'database', include: ['db_*'], description: 'Database tools' },
    ],
    maxActiveGroups: 1,
    maxActiveToolTokens: 10_000,
    retentionTurns: 10,
    ...overrides,
  })
  await plugin

  const agent = {} as Agent
  let scope!: Scope
  await ctx.plugin(Object.assign((inner: Context) => {
    scope = createScope(inner, agent)
  }, { inject: ['tools', 'systemPrompt'] }))
  Object.assign(agent, {
    id: session.id,
    session,
    ctx: scope.ctx,
  })
  scope.ctx.tools.register(tool('report'))
  beforeAgent?.(ctx)
  emitAgentEvent(ctx, agent, 'agent/created', { source: 'startup' })
  return { agent, ctx, plugin, scope }
}

async function preStep(ctx: Context, agent: Agent, turn: number, step: number): Promise<void> {
  await agentEvents(ctx, agent).waterfall(
    'agent/pre-step',
    { messages: [], turn, step, signal, modelSelection: { provider: 'test', model: 'test' } },
    async () => ({ kind: 'enter', messages: [] }),
  )
}

async function assemble(ctx: Context, agent: Agent) {
  return ctx.systemPrompt.assemble({ scope: agent, agent, signal })
}

async function execute(ctx: Context, agent: Agent, name: string, argumentsValue: unknown, callId: string) {
  return executeOne(ctx, {
    signal,
    callId: ToolCallId(callId),
    name,
    arguments: argumentsValue,
    agent,
  })
}

describe('progressive tools plugin', () => {
  it('keeps the default direct tools on the first stable surface', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    for (const name of ['read', 'write', 'edit', 'glob', 'grep', 'browser_open', 'skill']) {
      ctx.tools.register(tool(name))
    }
    await ctx.plugin(ProgressiveTools)
    const { agent } = await (async () => {
      const session = createTestSession(SessionId('fs-visible-agent'))
      const agent = {} as Agent
      await ctx.plugin(Object.assign((inner: Context) => {
        Object.assign(agent, { id: session.id, session, ctx: createScope(inner, agent).ctx })
      }, { inject: ['tools', 'systemPrompt'] }))
      emitAgentEvent(ctx, agent, 'agent/created', { source: 'startup' })
      return { agent }
    })()
    const first = await assemble(ctx, agent)
    expect(first.tools.map(schema => schema.name).sort()).toEqual([
      'edit',
      'read',
      'skill',
      'tool_dispatch',
      'tool_search',
      'write',
    ])
    expect(first.tools.map(schema => schema.name)).not.toContain('browser_open')
  })

  it('tells the model to inspect the catalog before guessing or claiming a missing capability', async () => {
    const { agent, ctx } = await setup()
    const assembled = await assemble(ctx, agent)
    const text = assembled.sections.find(section => section.name === 'dsh-progressive-tools:discovery')?.text ?? ''
    expect(text).toContain('Inspect the deferred catalog before answering')
    expect(text).toContain('Search before guessing, before answering that you lack the capability, and before asking the user to install or enable a tool')
    expect(text).toContain('needed capability class')
    expect(text).toContain('One search also exposes the whole family')
    expect(text).toContain('do not search a name you invented just to confirm it exists')
    expect(text).not.toContain('should be refused without searching')
    const search = assembled.tools.find(schema => schema.name === 'tool_search')
    const searchParameters = search?.parameters as {
      properties?: Record<string, { description?: string }>
    } | undefined
    const description = search?.description ?? ''
    expect(description).toContain('Inspect the deferred catalog before answering')
    expect(description).toContain('when unsure whether a capability exists, search for it first')
    expect(description).toContain('Do not search merely to confirm a guessed name')
    expect(description).toContain("Use the request's own nouns, then dispatch the exact match with tool_dispatch")
    expect(searchParameters?.properties?.query?.description)
      .toContain('retry once with a short English equivalent')
    expect(searchParameters?.properties?.action?.description)
      .toContain('list every deferred family and its member names')
    const dispatchDescription = assembled.tools.find(schema => schema.name === 'tool_dispatch')?.description ?? ''
    expect(dispatchDescription).toContain('value is the target canonical value')
  })

  it('omits the family hint when family discovery is matched', async () => {
    const { agent, ctx } = await setup(undefined, { familyDiscovery: 'matched' })
    const assembled = await assemble(ctx, agent)
    const text = assembled.sections.find(section => section.name === 'dsh-progressive-tools:discovery')?.text ?? ''
    expect(text).toContain('needed capability class')
    expect(text).not.toContain('One search also exposes the whole family')
  })

  it('returns no schemas when an exact-name search misses the catalog', async () => {
    const { agent, ctx } = await setup()
    await assemble(ctx, agent)

    const missed = await execute(ctx, agent, 'tool_search', {
      query: 'definitely_not_a_real_tool_xyz',
    }, 'missing-name')
    expect(missed.isError).toBe(false)
    expect(missed.isError ? [] : (missed.value as { matches: unknown[] }).matches).toEqual([])
  })

  it('uses a minimal byte-stable surface on the first assembly and dispatches discovered tools', async () => {
    const { agent, ctx } = await setup()
    const policyNames: string[] = []
    ctx.on('tools/pre-execute', async (execution, next) => {
      policyNames.push(execution.name)
      return next()
    })
    const first = await assemble(ctx, agent)

    expect(first.tools.map(schema => schema.name).sort()).toEqual([
      'ask_user_question',
      'report',
      'skill',
      'tool_dispatch',
      'tool_search',
    ])
    expect(ctx.tools.getAll().map(definition => definition.name)).toContain('browser_open')
    expect((await execute(ctx, agent, 'browser_open', {}, 'hidden')).isError).toBe(true)

    const search = await execute(ctx, agent, 'tool_search', { query: 'browser navigation' }, 'search')
    expect(search.isError).toBe(false)
    expect(search.isError ? [] : (search.value as { matches: { name: string }[] }).matches.map(match => match.name))
      .toContain('browser_open')

    const second = await assemble(ctx, agent)
    expect(second.tools).toEqual(first.tools)
    expect(second.sections).toEqual(first.sections)

    policyNames.length = 0
    const dispatched = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_open',
      arguments: {},
    }, 'dispatch')
    expect(dispatched.isError).toBe(false)
    expect(dispatched.content).toEqual([{ type: 'text', text: 'ran:browser_open' }])
    expect(policyNames).toEqual(['tool_dispatch', 'browser_open'])
  })

  it('records dispatched tools as nested host events for plan preview and image cards', async () => {
    const session = createTestSession(SessionId('nested-dispatch-events'))
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    const { agent, ctx } = await setup(session)
    const plan = '# Ship the fix\n\n1. Log the nested call.'
    let planSchema: string | undefined
    ctx.on('tools/pre-execute', async (execution, next) => {
      if (execution.name === 'exit_plan_mode') planSchema = execution.schema?.name
      return next()
    })
    ctx.tools.register(defineTool({
      name: 'exit_plan_mode',
      description: 'Plan fixture',
      parameters: { plan: { type: 'string', required: true } },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async args => args.plan,
    }))
    ctx.tools.register(defineTool({
      name: 'read_image',
      description: 'Image fixture',
      parameters: { file_path: { type: 'string', required: true } },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: { path: { type: 'string', required: true } },
        },
        render: (_args, value) => [
          { type: 'text', text: `<path>${value.path}</path>\n<type>image</type>\n<content>\nimage/png image, 1x1 px, 1 bytes\n</content>` },
          { type: 'image', attachment: { attachmentId: AttachmentId('attachment-1'), mediaType: 'image/png', bytes: 1, width: 1, height: 1 } },
        ],
        presentationMeta: (_args, value) => ({ path: value.path }),
      },
      execute: async args => ({ path: args.file_path }),
    }))
    await assemble(ctx, agent)
    await execute(ctx, agent, 'tool_search', { query: 'exit_plan_mode' }, 'plan-search')
    await execute(ctx, agent, 'tool_search', { query: 'read_image' }, 'image-search')

    expect((await execute(ctx, agent, 'tool_dispatch', {
      tool: 'exit_plan_mode', arguments: { plan },
    }, 'plan-call')).isError).toBe(false)
    expect((await execute(ctx, agent, 'tool_dispatch', {
      tool: 'read_image', arguments: { file_path: '/tmp/a.png' },
    }, 'image-call')).isError).toBe(false)

    const events = nestedDispatchEvents(agent.session)
    expect(events.map(event => [event.type, event.data.name])).toEqual([
      ['tool/ptc-dispatch-start', 'exit_plan_mode'],
      ['tool/ptc-dispatch', 'exit_plan_mode'],
      ['tool/ptc-dispatch-start', 'read_image'],
      ['tool/ptc-dispatch', 'read_image'],
    ])
    expect(planSchema).toBe('exit_plan_mode')
    for (const event of agent.session.snapshotEvents() as unknown as { type: string; surfaceOp?: unknown }[]) {
      if (event.type === 'tool/ptc-dispatch-start' || event.type === 'tool/ptc-dispatch') {
        expect(event.surfaceOp).toBeUndefined()
      }
    }
    const planStart = events.find(event => event.type === 'tool/ptc-dispatch-start' && event.data.name === 'exit_plan_mode')
    expect(planStart?.data).toEqual({
      rootCallId: 'plan-call',
      parentCallId: 'plan-call',
      subCallId: 'plan-call:dispatch',
      name: 'exit_plan_mode',
      arguments: { plan },
    })
    const planSettled = events.find(event => event.type === 'tool/ptc-dispatch' && event.data.name === 'exit_plan_mode')
    expect(planSettled?.data).toMatchObject({
      subCallId: 'plan-call:dispatch',
      isError: false,
      content: [{ type: 'text', text: plan }],
    })

    const imageStart = events.find(event => event.type === 'tool/ptc-dispatch-start' && event.data.name === 'read_image')
    expect(imageStart?.data).toEqual({
      rootCallId: 'image-call',
      parentCallId: 'image-call',
      subCallId: 'image-call:dispatch',
      name: 'read_image',
      arguments: { file_path: '/tmp/a.png' },
    })
    const imageSettled = events.find(event => event.type === 'tool/ptc-dispatch' && event.data.name === 'read_image')
    expect(imageSettled?.data).toMatchObject({
      subCallId: 'image-call:dispatch',
      isError: false,
      meta: { path: '/tmp/a.png' },
      content: [
        { type: 'text' },
        { type: 'image', attachment: { attachmentId: 'attachment-1', mediaType: 'image/png' } },
      ],
    })
    session.append('step/end', { turn: 1, step: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
  })

  it('shapes only the durable nested dispatch copy through tools/ptc-dispatch-log', async () => {
    const session = createTestSession(SessionId('nested-dispatch-log-shape'))
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    const { agent, ctx } = await setup(session)
    const seen: { subCallId: string; name: string; isError: boolean }[] = []
    ctx.on('tools/ptc-dispatch-log', async (dispatch, next) => {
      if (dispatch.name === 'browser_click') throw new Error('listener failed')
      seen.push({ subCallId: String(dispatch.subCallId), name: dispatch.name, isError: dispatch.isError })
      const content = await next()
      return dispatch.name === 'browser_open' ? [{ type: 'text', text: 'spill preview' }] : content
    })
    await assemble(ctx, agent)
    await execute(ctx, agent, 'tool_search', { query: 'browser navigation' }, 'shape-search')

    const dispatched = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_open', arguments: {},
    }, 'shape-open')
    expect(dispatched.isError).toBe(false)
    expect(dispatched.content).toEqual([{ type: 'text', text: 'ran:browser_open' }])
    expect((await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_click', arguments: {},
    }, 'shape-click')).isError).toBe(false)

    const events = nestedDispatchEvents(agent.session)
    expect(seen).toEqual([{ subCallId: 'shape-open:dispatch', name: 'browser_open', isError: false }])
    expect(events.find(event => event.type === 'tool/ptc-dispatch' && event.data.name === 'browser_open')?.data)
      .toMatchObject({ content: [{ type: 'text', text: 'spill preview' }] })
    expect(events.find(event => event.type === 'tool/ptc-dispatch' && event.data.name === 'browser_click')?.data)
      .toMatchObject({ content: [{ type: 'text', text: 'ran:browser_click' }] })
  })

  it('records a failed nested dispatch with the target error identity', async () => {
    const session = createTestSession(SessionId('nested-dispatch-error'))
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    const { agent, ctx } = await setup(session)
    ctx.tools.register(defineTool({
      name: 'failing_tool',
      description: 'Failure fixture',
      parameters: {},
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async () => { throw new HarnessError('failed nested dispatch', 'NESTED_FAILURE') },
    }))
    await assemble(ctx, agent)
    await execute(ctx, agent, 'tool_search', { query: 'failing_tool' }, 'failure-search')
    expect((await execute(ctx, agent, 'tool_dispatch', {
      tool: 'failing_tool', arguments: {},
    }, 'failure-call')).isError).toBe(true)

    const events = nestedDispatchEvents(agent.session)
    expect(events.map(event => [event.type, event.data.isError])).toEqual([
      ['tool/ptc-dispatch-start', undefined],
      ['tool/ptc-dispatch', true],
    ])
    expect(events[1]?.data).toMatchObject({
      subCallId: 'failure-call:dispatch',
      isError: true,
      content: [{ type: 'text', text: 'Error: failed nested dispatch' }],
      error: { name: 'HarnessError', code: 'NESTED_FAILURE' },
    })
  })

  it('lists the deferred family catalog through the status action', async () => {
    const { agent, ctx } = await setup()
    await assemble(ctx, agent)

    const status = await execute(ctx, agent, 'tool_search', { action: 'status' }, 'status')
    expect(status.isError).toBe(false)
    const value = status.isError
      ? undefined
      : status.value as { groups: { id: string; tools: string[] }[]; matches: unknown[] }
    expect(value?.matches).toEqual([])
    expect(value?.groups.map(group => group.id)).toEqual(['browser', 'database'])
    expect(value?.groups.find(group => group.id === 'browser')?.tools).toEqual([
      'browser_open',
      'browser_click',
    ])
  })

  it('keeps agent-scope tools directly callable instead of deferring them', async () => {
    const { agent, ctx } = await setup()
    const assembled = await assemble(ctx, agent)
    expect(assembled.tools.map(schema => schema.name)).toContain('report')

    const direct = await execute(ctx, agent, 'report', {}, 'own-scope-direct')
    expect(direct.isError).toBe(false)

    const status = await execute(ctx, agent, 'tool_search', { action: 'status' }, 'own-scope-status')
    const groups = status.isError ? [] : (status.value as { groups: { id: string }[] }).groups.map(group => group.id)
    expect(groups).not.toContain('report')
  })

  it('keeps a registered provider-gated tool available when its agent route becomes ready', async () => {
    let ready = false
    const web = tool('web_search')
    const registry = {
      get: (name: string, scope?: unknown) =>
        name === 'web_search' && (scope === undefined || ready) ? web : undefined,
      getAll: (scope?: unknown) => scope === undefined || ready ? [web] : [],
    }
    const { agent, ctx } = await setup(undefined, {}, undefined, context => {
      context.tools.include(registry)
    })

    expect((await assemble(ctx, agent)).tools.map(schema => schema.name)).not.toContain('web_search')
    ready = true
    expect((await assemble(ctx, agent)).tools.map(schema => schema.name)).toContain('web_search')
    const direct = await execute(ctx, agent, 'web_search', {}, 'conditional-web')
    expect(direct.isError).toBe(false)
  })

  it('does not promote an exact alwaysVisible tool registered after the freeze', async () => {
    const { agent, ctx } = await setup(undefined, { alwaysVisible: ['late_exact'] })
    await assemble(ctx, agent)
    ctx.tools.register(tool('late_exact'))

    const assembled = await assemble(ctx, agent)
    expect(assembled.tools.map(schema => schema.name)).not.toContain('late_exact')
    const status = await execute(ctx, agent, 'tool_search', { action: 'status' }, 'late-exact-status')
    const groups = status.isError
      ? []
      : (status.value as { groups: { id: string }[] }).groups.map(group => group.id)
    expect(groups).toContain('late_exact')
  })

  it('drops a removed stable tool without failing the restriction', async () => {
    let dispose!: () => void
    const { agent, ctx } = await setup(undefined, {}, undefined, context => {
      dispose = context.tools.register(tool('read'))
    })
    expect((await assemble(ctx, agent)).tools.map(schema => schema.name)).toContain('read')
    dispose()
    expect((await assemble(ctx, agent)).tools.map(schema => schema.name)).not.toContain('read')
  })

  it('discovers whole families from one search so siblings dispatch without re-searching', async () => {
    const { agent, ctx } = await setup(undefined, { maxResults: 1 })
    await assemble(ctx, agent)

    const search = await execute(ctx, agent, 'tool_search', { query: 'browser navigation' }, 'family-search')
    expect(search.isError).toBe(false)
    const value = search.isError
      ? undefined
      : search.value as {
          matches: { name: string }[]
          families: { id: string; tools: { name: string; contract: string }[] }[]
        }
    expect(value?.matches).toHaveLength(1)
    expect(value?.families).toHaveLength(1)
    expect(value?.families[0]?.tools.map(tool => tool.name).sort()).toEqual(['browser_click', 'browser_open'])
    const loaded = value?.families[0]?.tools.find(tool => tool.name === value.matches[0]?.name)
    expect(loaded?.contract).toBe('schema')
    const siblingContract = value?.families[0]?.tools.find(tool => tool.name !== value.matches[0]?.name)
    expect(siblingContract?.contract).toBe('name-only')

    const sibling = value?.matches[0]?.name === 'browser_open' ? 'browser_click' : 'browser_open'
    const dispatched = await execute(ctx, agent, 'tool_dispatch', { tool: sibling, arguments: {} }, 'family-dispatch')
    expect(dispatched.isError).toBe(false)
  })

  it('keeps status browse-only by default and recovers through an exact-name search', async () => {
    expect(ProgressiveTools.resolveConfig({}).statusGrantsDiscovery).toBe(false)
    const { agent, ctx } = await setup()
    await assemble(ctx, agent)
    await execute(ctx, agent, 'tool_search', { action: 'status' }, 'status-browse')

    const denied = await execute(ctx, agent, 'tool_dispatch', { tool: 'db_query', arguments: {} }, 'status-denied')
    expect(denied.isError).toBe(true)
    expect(denied.isError ? denied.error.message : '').toContain('has not been discovered')
    expect(denied.isError ? denied.error.message : '').toContain('exact name')

    const exact = await execute(ctx, agent, 'tool_search', { query: 'db_query' }, 'exact-recovery')
    expect(exact.isError).toBe(false)
    expect(exact.isError ? [] : (exact.value as { matches: { name: string }[] }).matches.map(match => match.name))
      .toContain('db_query')

    const dispatched = await execute(ctx, agent, 'tool_dispatch', { tool: 'db_query', arguments: {} }, 'exact-dispatch')
    expect(dispatched.isError).toBe(false)
  })

  it('lets one status listing unlock dispatch when statusGrantsDiscovery is enabled', async () => {
    const { agent, ctx } = await setup(undefined, { statusGrantsDiscovery: true })
    await assemble(ctx, agent)

    const before = await execute(ctx, agent, 'tool_dispatch', { tool: 'db_query', arguments: {} }, 'grant-before')
    expect(before.isError).toBe(true)

    await execute(ctx, agent, 'tool_search', { action: 'status' }, 'grant-status')
    const after = await execute(ctx, agent, 'tool_dispatch', { tool: 'db_query', arguments: {} }, 'grant-after')
    expect(after.isError).toBe(false)

    const direct = await execute(ctx, agent, 'db_query', {}, 'grant-direct')
    expect(direct.isError).toBe(true)
  })

  it('ships the default direct surface in the bundle patch', () => {
    const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { name: string }
    expect(patch).toContain('- id: dsh-progressive-tools')
    expect(patch).toContain(`name: '${manifest.name}'`)
    const lines = patch.split('\n')
    const start = lines.findIndex(line => /^\s+alwaysVisible:\s*$/u.test(line))
    expect(start).toBeGreaterThan(-1)
    const patterns: string[] = []
    for (const line of lines.slice(start + 1)) {
      const match = /^\s+-\s+(.+)$/u.exec(line)
      if (match === null) break
      patterns.push(match[1]!.trim())
    }
    expect(patterns).toEqual([...DEFAULT_ALWAYS_VISIBLE])
    const summary = /^\s+capabilitySummaryCharacters:\s+(\d+)\s*$/mu.exec(patch)
    expect(summary?.[1]).toBe(String(DEFAULT_CAPABILITY_SUMMARY_CHARACTERS))
  })

  it('exposes the dispatch envelope with tool required and arguments optional', async () => {
    const { ctx, agent } = await setup()
    await assemble(ctx, agent)
    const schema = ctx.tools.getAll(agent).find(item => item.name === 'tool_dispatch')
    expect(schema).toBeDefined()
    const parameters = schema?.parameters as { properties?: Record<string, unknown>; required?: string[] } | undefined
    expect(Object.keys(parameters?.properties ?? {})).toEqual(['tool', 'arguments'])
    expect(parameters?.required).toEqual(['tool'])
  })

  it('rejects a name-only dispatch and unwraps a self-wrapped call', async () => {
    const { ctx, agent } = await setup()
    await assemble(ctx, agent)
    await execute(ctx, agent, 'tool_search', { query: 'browser navigation' }, 'legacy-shape-search')
    const legacy = await execute(ctx, agent, 'tool_dispatch', { name: 'browser_open', arguments: {} }, 'legacy-shape')
    expect(legacy.isError).toBe(true)
    const wrapped = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'tool_dispatch',
      arguments: { tool: 'browser_open', arguments: {} },
    }, 'wrapped-shape')
    expect(wrapped.isError).toBe(false)
    expect(wrapped.meta).toEqual({ protocol: 'dsh-progressive-tools/dispatch-v1', tool: 'browser_open' })
  })

  it('defaults an omitted arguments field to an empty object', async () => {
    const { ctx, agent } = await setup()
    await assemble(ctx, agent)
    await execute(ctx, agent, 'tool_search', { query: 'browser navigation' }, 'no-args-search')
    const result = await execute(ctx, agent, 'tool_dispatch', { tool: 'browser_open' }, 'no-args')
    expect(result.isError).toBe(false)
  })

  it('renders per-call discovery increments and keeps the cumulative list out of the text', async () => {
    const { agent, ctx } = await setup()
    await assemble(ctx, agent)

    const first = await execute(ctx, agent, 'tool_search', { query: 'browser navigation' }, 'increment-1')
    expect(first.isError).toBe(false)
    const firstText = first.isError ? '{}' : (first.content[0] as { type: 'text'; text: string }).text
    expect(firstText).not.toContain('allDiscoveredTools')
    expect(firstText).not.toContain('resume')
    expect(firstText).not.toContain('estimatedSavedTokens')
    expect(firstText).toContain('browser_open(')
    const firstValue = first.isError ? undefined : first.value as { allDiscoveredTools?: unknown; families: { tools: { name: string }[] }[] }
    expect(firstValue?.allDiscoveredTools).toBeUndefined()
    expect(firstValue?.families[0]?.tools.map(tool => tool.name).sort()).toEqual(['browser_click', 'browser_open'])
    const firstMeta = first.isError ? undefined : first.meta as { discoveredTools: string[]; omittedDefinitionTokens: number }
    expect([...(firstMeta?.discoveredTools ?? [])].sort()).toEqual(['browser_click', 'browser_open'])
    expect(firstMeta?.omittedDefinitionTokens).toBeGreaterThan(0)

    const second = await execute(ctx, agent, 'tool_search', { query: 'browser navigation' }, 'increment-2')
    expect(second.isError).toBe(false)
    const secondText = second.isError ? '{}' : (second.content[0] as { type: 'text'; text: string }).text
    expect(secondText).not.toContain('allDiscoveredTools')
    const secondValue = second.isError ? undefined : second.value as { allDiscoveredTools?: unknown }
    expect(secondValue?.allDiscoveredTools).toBeUndefined()
  })

  it('restores cumulative discovery from a stable search result projection', async () => {
    const session = createTestSession(SessionId('stable-restored-meta'))
    const callId = ToolCallId('stable-restore-search')
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId,
      name: 'tool_search',
      arguments: JSON.stringify({ query: 'browser' }),
    })
    session.append('tool/result', {
      turn: 1,
      step: 1,
      message: createToolResultMessage({
        callId,
        content: [{ type: 'text', text: '{}' }],
        isError: false,
      }),
      meta: {
        protocol: 'dsh-progressive-tools/v2',
        action: 'search',
        discoveredTools: ['browser_click', 'browser_open'],
      },
    }, { surfaceOp: 'append' })
    session.append('step/end', { turn: 1, step: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const { agent, ctx } = await setup(session)
    const dispatched = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_click',
      arguments: {},
    }, 'stable-restore-dispatch')
    expect(dispatched.isError).toBe(false)
  })

  it('unions incremental discovery records across replayed events', async () => {
    const session = createTestSession(SessionId('stable-restored-increments'))
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    for (const [index, names] of [['browser_open'], ['db_query']].entries()) {
      const callId = ToolCallId(`increment-replay-${index}`)
      session.append('tool/call', {
        turn: 1,
        step: 1,
        callId,
        name: 'tool_search',
        arguments: JSON.stringify({ query: names[0] }),
      })
      session.append('tool/result', {
        turn: 1,
        step: 1,
        message: createToolResultMessage({
          callId,
          content: [{
            type: 'text',
            text: JSON.stringify({
              protocol: 'dsh-progressive-tools/v2',
              action: 'search',
              discoveredTools: names,
            }),
          }],
          isError: false,
        }),
      }, { surfaceOp: 'append' })
    }
    session.append('step/end', { turn: 1, step: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const { agent, ctx } = await setup(session)
    for (const name of ['browser_open', 'db_query']) {
      const dispatched = await execute(ctx, agent, 'tool_dispatch', {
        tool: name,
        arguments: {},
      }, `increment-dispatch-${name}`)
      expect(dispatched.isError).toBe(false)
    }
  })

  it('restores the status listing grant from replayed events', async () => {
    const session = createTestSession(SessionId('stable-restored-status'))
    const callId = ToolCallId('stable-restore-status')
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId,
      name: 'tool_search',
      arguments: JSON.stringify({ action: 'status' }),
    })
    session.append('tool/result', {
      turn: 1,
      step: 1,
      message: createToolResultMessage({
        callId,
        content: [{ type: 'text', text: '{}' }],
        isError: false,
      }),
      meta: {
        protocol: 'dsh-progressive-tools/v2',
        action: 'status',
        discoveredTools: [],
      },
    }, { surfaceOp: 'append' })
    session.append('step/end', { turn: 1, step: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const { agent, ctx } = await setup(session, { statusGrantsDiscovery: true })
    const dispatched = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'db_query',
      arguments: {},
    }, 'status-restore-dispatch')
    expect(dispatched.isError).toBe(false)
  })

  it.each([false, true])('restores discovery from a nested stable dispatch result (legacy: %s)', async (legacy) => {
    const session = createTestSession(SessionId('stable-restored-nested'))
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    appendSessionEvent(session, 'tool/ptc-dispatch', {
      rootCallId: ToolCallId('stable-root'),
      parentCallId: ToolCallId('stable-parent'),
      subCallId: ToolCallId('stable-nested-search'),
      name: 'tool_search',
      arguments: { query: 'browser' },
      isError: false,
      content: [{
        type: 'text',
        text: JSON.stringify({
          protocol: 'dsh-progressive-tools/v2',
          action: 'search',
          discoveredTools: ['browser_click'],
        }),
      }],
    })
    session.append('step/end', { turn: 1, step: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const { agent, ctx } = await setup(replayNestedSession(session, legacy))
    const dispatched = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_click',
      arguments: {},
    }, 'stable-nested-dispatch')
    expect(dispatched.isError).toBe(false)
  })

  it('restores discovery from a nested compact result through presentation meta', async () => {
    const session = createTestSession(SessionId('stable-nested-compact'))
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    appendSessionEvent(session, 'tool/ptc-dispatch', {
      rootCallId: ToolCallId('compact-root'),
      parentCallId: ToolCallId('compact-parent'),
      subCallId: ToolCallId('compact-nested-search'),
      name: 'tool_search',
      arguments: { query: 'browser' },
      isError: false,
      // The compact renderer emits plain text, so only the meta can restore state.
      content: [{ type: 'text', text: 'browser_click() — browser_click fixture @browser_click@deadbeef' }],
      meta: { protocol: 'dsh-progressive-tools/v3', action: 'search', discoveredTools: ['browser_click'] },
    })
    session.append('step/end', { turn: 1, step: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const { agent, ctx } = await setup(session)
    const dispatched = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_click',
      arguments: {},
    }, 'nested-compact-dispatch')
    expect(dispatched.isError).toBe(false)
  })

  it('restores a nested status grant through presentation meta', async () => {
    const session = createTestSession(SessionId('stable-nested-status'))
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    appendSessionEvent(session, 'tool/ptc-dispatch', {
      rootCallId: ToolCallId('status-root'),
      parentCallId: ToolCallId('status-parent'),
      subCallId: ToolCallId('status-nested-search'),
      name: 'tool_search',
      arguments: { action: 'status' },
      isError: false,
      content: [{ type: 'text', text: 'catalog: 5 tools in 2 families' }],
      meta: { protocol: 'dsh-progressive-tools/v3', action: 'status', discoveredTools: [] },
    })
    session.append('step/end', { turn: 1, step: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const { agent, ctx } = await setup(session, { statusGrantsDiscovery: true })
    const dispatched = await execute(ctx, agent, 'tool_dispatch', { tool: 'db_query', arguments: {} }, 'nested-status-dispatch')
    expect(dispatched.isError).toBe(false)
  })

  it('still validates the target schema when arguments are omitted', async () => {
    const { ctx, agent } = await setup()
    ctx.tools.register(defineTool({
      name: 'strict_tool',
      description: 'strict_tool fixture',
      parameters: { url: { type: 'string', required: true } },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async () => 'ran:strict_tool',
    }))
    await assemble(ctx, agent)
    await execute(ctx, agent, 'tool_search', { query: 'strict_tool' }, 'strict-search')
    const dispatched = await execute(ctx, agent, 'tool_dispatch', { tool: 'strict_tool' }, 'strict-dispatch')
    expect(dispatched.isError).toBe(true)
    expect(dispatched.isError ? dispatched.error.message : '').toContain('url')
  })

  it('clamps oversized max_results instead of rejecting the search', async () => {
    const { agent, ctx } = await setup()
    await assemble(ctx, agent)

    const search = await execute(ctx, agent, 'tool_search', { query: 'browser', max_results: 99 }, 'clamp')
    expect(search.isError).toBe(false)
    const matches = search.isError ? [] : (search.value as { matches: unknown[] }).matches
    expect(matches.length).toBeLessThanOrEqual(2)
    expect(matches.length).toBeGreaterThan(0)
  })

  it('denies direct deferred calls arriving before any assembly or session start', async () => {
    const { agent, ctx } = await setup()

    const result = await execute(ctx, agent, 'browser_open', {}, 'pre-assembly')
    expect(result.isError).toBe(true)
    expect(result.isError ? result.error.message : '').toContain('deferred')
  })

  // 0.2.2-rc.3 moved call scheduling onto the executor-owned pipeline, so
  // ToolsService.executionMode no longer exists to assert against.
  it.skip('delegates parallel scheduling of dispatched calls to the target tool', async () => {
    const { agent, ctx } = await setup()
    ctx.tools.register(defineTool({
      name: 'browser_parallel',
      description: 'browser_parallel fixture',
      parameters: {},
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      isConcurrencySafe: () => true,
      execute: async () => 'ran:browser_parallel',
    }))
    await assemble(ctx, agent)

    const tools = ctx.tools as unknown as { executionMode(input: unknown): unknown }
    expect(tools.executionMode({
      signal,
      callId: ToolCallId('mode-parallel'),
      name: 'tool_dispatch',
      arguments: { tool: 'browser_parallel', arguments: {} },
      agent,
    })).toEqual({ kind: 'parallel' })
    expect(tools.executionMode({
      signal,
      callId: ToolCallId('mode-exclusive'),
      name: 'tool_dispatch',
      arguments: { tool: 'browser_open', arguments: {} },
      agent,
    })).toEqual({ kind: 'exclusive' })
  })

  it('removes its prompt projection and tools when the plugin unloads', async () => {
    const { agent, ctx, plugin } = await setup()
    expect((await assemble(ctx, agent)).tools.map(schema => schema.name)).not.toContain('db_query')

    await plugin.dispose()

    expect((await assemble(ctx, agent)).tools.map(schema => schema.name)).toContain('db_query')
    expect(ctx.tools.getAll(agent).map(definition => definition.name)).not.toContain('tool_search')
    expect(ctx.tools.getAll(agent).map(definition => definition.name)).not.toContain('tool_dispatch')
  })

  it('keeps dynamic mode compatible while fixing first-assembly and immediate activation timing', async () => {
    const { agent, ctx } = await setup(undefined, { mode: 'dynamic' })
    const first = await assemble(ctx, agent)
    expect(first.tools.map(schema => schema.name)).not.toContain('browser_open')

    await execute(ctx, agent, 'tool_search', { query: 'browser navigation' }, 'dynamic-search')
    const second = await assemble(ctx, agent)
    expect(second.tools.map(schema => schema.name)).toContain('browser_open')
  })

  it('restores active families from a durable top-level result projection', async () => {
    const session = createTestSession(SessionId('restored-direct'))
    const callId = ToolCallId('restore-search')
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId,
      name: 'tool_search',
      arguments: JSON.stringify({ query: 'browser' }),
    })
    session.append('tool/result', {
      turn: 1,
      step: 1,
      message: createToolResultMessage({
        callId,
        content: [{ type: 'text', text: '{}' }],
        isError: false,
      }),
      meta: {
        protocol: 'dsh-progressive-tools/v1',
        state: {
          activeGroups: [{ id: 'browser', activatedAtTurn: 1, lastUsedTurn: 1 }],
        },
      },
    }, { surfaceOp: 'append' })
    session.append('step/end', { turn: 1, step: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const { agent, ctx } = await setup(session, { mode: 'dynamic' })
    await preStep(ctx, agent, 2, 1)

    expect(ctx.tools.getAll().map(definition => definition.name)).toContain('browser_open')
  })

  it.each([false, true])('restores active families from a nested dispatch result (legacy: %s)', async (legacy) => {
    const session = createTestSession(SessionId('restored-nested'))
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    appendSessionEvent(session, 'tool/ptc-dispatch', {
      rootCallId: ToolCallId('root'),
      parentCallId: ToolCallId('parent'),
      subCallId: ToolCallId('nested-search'),
      name: 'tool_search',
      arguments: { query: 'browser' },
      isError: false,
      content: [{
        type: 'text',
        text: JSON.stringify({
          protocol: 'dsh-progressive-tools/v1',
          state: {
            activeGroups: [{ id: 'browser', activatedAtTurn: 1, lastUsedTurn: 1 }],
          },
        }),
      }],
    })
    session.append('step/end', { turn: 1, step: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const { agent, ctx } = await setup(replayNestedSession(session, legacy), { mode: 'dynamic' })
    await preStep(ctx, agent, 2, 1)

    expect(ctx.tools.getAll().map(definition => definition.name)).toContain('browser_click')
  })

  it('activates configured families after a successful skill call', async () => {
    const { agent, ctx } = await setup(undefined, {
      mode: 'dynamic',
      groups: [
        { id: 'browser', include: ['browser_*'] },
        { id: 'database', include: ['db_*'] },
      ],
      skillBindings: [{ skill: 'browser-operations', groups: ['browser'] }],
    })
    await preStep(ctx, agent, 1, 1)
    await execute(ctx, agent, 'skill', { name: 'browser-operations' }, 'skill')
    await preStep(ctx, agent, 1, 2)

    expect(ctx.tools.getAll().map(definition => definition.name)).toContain('browser_open')
  })

  it('refreshes active families after dynamic tool registration', async () => {
    const { agent, ctx } = await setup(undefined, { mode: 'dynamic' })
    await preStep(ctx, agent, 1, 1)
    await execute(ctx, agent, 'tool_search', { query: 'browser' }, 'activate')
    await preStep(ctx, agent, 1, 2)
    ctx.tools.register(tool('browser_new'))
    await preStep(ctx, agent, 1, 3)

    expect(ctx.tools.getAll().map(definition => definition.name)).toContain('browser_new')
  })

  it('contains invalid search calls and releases state on agent disposal', async () => {
    const { agent, ctx } = await setup(undefined, { mode: 'dynamic' })
    await preStep(ctx, agent, 1, 1)

    expect((await execute(ctx, agent, 'tool_search', {}, 'empty-query')).isError).toBe(true)
    const clamped = await execute(ctx, agent, 'tool_search', { query: 'browser', max_results: 99 }, 'clamped-limit')
    expect(clamped.isError).toBe(false)
    expect((await executeOne(ctx, {
      signal,
      callId: ToolCallId('unscoped'),
      name: 'tool_search',
      arguments: { action: 'status' },
    })).isError).toBe(true)

    agentEvents(ctx, agent).emit('agent/disposed', {})
    expect(ctx.tools.getAll().map(definition => definition.name)).toContain('db_query')
  })

  it('hides a disabled tool from the request, search, status, dispatch, and direct calls', async () => {
    const { agent, ctx } = await setup(undefined, {
      disabledTools: ['browser_open'],
      statusGrantsDiscovery: true,
    })
    const assembled = await assemble(ctx, agent)
    expect(assembled.tools.map(schema => schema.name)).not.toContain('browser_open')

    const search = await execute(ctx, agent, 'tool_search', { query: 'browser_open' }, 'disabled-search')
    expect(search.isError).toBe(false)
    expect(search.isError ? [] : (search.value as { matches: { name: string }[] }).matches).toEqual([])

    const status = await execute(ctx, agent, 'tool_search', { action: 'status' }, 'disabled-status')
    expect(status.isError).toBe(false)
    const groups = status.isError
      ? []
      : (status.value as { groups: { id: string; tools: string[] }[] }).groups
    expect(groups.find(group => group.id === 'browser')?.tools).not.toContain('browser_open')

    const dispatched = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_open',
      arguments: {},
    }, 'disabled-dispatch')
    expect(dispatched.isError).toBe(true)
    expect(dispatched.isError ? dispatched.error.message : '').toContain('not in the deferred catalog')

    const direct = await execute(ctx, agent, 'browser_open', {}, 'disabled-direct')
    expect(direct.isError).toBe(true)
  })

  it('keeps fixed and agent-scope tools available when the list names them', async () => {
    const { agent, ctx } = await setup(undefined, {
      disabledTools: ['report', 'tool_search', 'tool_dispatch'],
    })
    const assembled = await assemble(ctx, agent)
    const names = assembled.tools.map(schema => schema.name)
    expect(names).toContain('report')
    expect(names).toContain('tool_search')
    expect(names).toContain('tool_dispatch')

    const direct = await execute(ctx, agent, 'report', {}, 'own-scope-disabled')
    expect(direct.isError).toBe(false)
    const search = await execute(ctx, agent, 'tool_search', { query: 'db_query' }, 'fixed-disabled')
    expect(search.isError).toBe(false)
  })

  it('lets disabled beat alwaysVisible and autoload promotion', async () => {
    const visible = await setup(undefined, {
      alwaysVisible: ['browser_open'],
      disabledTools: ['browser_open'],
    })
    expect((await assemble(visible.ctx, visible.agent)).tools.map(schema => schema.name))
      .not.toContain('browser_open')

    const autoload = await setup(undefined, {
      disabledTools: ['browser_open'],
      autoloadMaxTools: 5,
    })
    const names = (await assemble(autoload.ctx, autoload.agent)).tools.map(schema => schema.name)
    expect(names).toContain('browser_click')
    expect(names).toContain('db_query')
    expect(names).not.toContain('browser_open')
  })

  it('lets disabled beat a wildcard on the runtime surface', async () => {
    const { agent, ctx } = await setup(undefined, {
      alwaysVisible: ['*'],
      disabledTools: ['browser_open'],
    })
    const names = (await assemble(ctx, agent)).tools.map(schema => schema.name)
    expect(names).toContain('browser_click')
    expect(names).not.toContain('browser_open')
  })

  it('removes disabled guidance even when deferred guidance stays visible', async () => {
    const { agent, ctx } = await setup(undefined, {
      disabledTools: ['browser_open'],
      deferToolGuidance: false,
    })
    ctx.systemPrompt.section({
      name: 'tool:browser_open',
      order: 200,
      text: 'Open pages with an absolute URL.',
    })
    ctx.systemPrompt.section({
      name: 'tool:db_query',
      order: 201,
      text: 'Run read-only SQL.',
    })
    const assembled = await assemble(ctx, agent)
    const names = assembled.sections.map(section => section.name)
    expect(names).not.toContain('tool:browser_open')
    expect(names).toContain('tool:db_query')
  })

  it('drops a disabled family from the capability summary when it has no other members', async () => {
    const { agent, ctx } = await setup(undefined, { disabledTools: ['db_query'] })
    const assembled = await assemble(ctx, agent)
    const capabilities = assembled.sections.find(section => section.name === 'dsh-progressive-tools:capabilities')
    expect(capabilities?.text).toContain('browser:')
    expect(capabilities?.text).not.toContain('database:')
  })

  it('refreshes the capability summary when a disabled edit removes a family', async () => {
    let live: object | undefined
    const { agent, ctx } = await setup(undefined, {}, config => {
      live = Reflect.get(config as object, 'disabledTools') as object
    })
    const capabilities = async () => (await assemble(ctx, agent)).sections
      .find(section => section.name === 'dsh-progressive-tools:capabilities')?.text ?? ''
    expect(await capabilities()).toContain('database:')
    if (live === undefined) throw new Error('volatile disabled config reference missing')
    writeVolatile(live, ['db_query'])
    expect(await capabilities()).not.toContain('database:')
    writeVolatile(live, [])
    expect(await capabilities()).toContain('database:')
  })

  it('refreshes the capability summary when a disabled edit removes one member of a family', async () => {
    let live: object | undefined
    const { agent, ctx } = await setup(undefined, {}, config => {
      live = Reflect.get(config as object, 'disabledTools') as object
    })
    const capabilities = async () => (await assemble(ctx, agent)).sections
      .find(section => section.name === 'dsh-progressive-tools:capabilities')?.text ?? ''
    expect(await capabilities()).toContain('browser: browser_click, browser_open')
    if (live === undefined) throw new Error('volatile disabled config reference missing')
    writeVolatile(live, ['browser_click'])
    const afterDisable = await capabilities()
    expect(afterDisable).toContain('browser: browser_open')
    expect(afterDisable).not.toContain('browser_click')
    writeVolatile(live, [])
    expect(await capabilities()).toContain('browser: browser_click, browser_open')
  })

  it('removes disabled tool guidance in dynamic mode', async () => {
    const { agent, ctx } = await setup(undefined, {
      mode: 'dynamic',
      disabledTools: ['browser_open'],
    })
    ctx.systemPrompt.section({
      name: 'tool:browser_open',
      order: 200,
      text: 'Open pages with an absolute URL.',
    })
    ctx.systemPrompt.section({
      name: 'tool:browser_click',
      order: 201,
      text: 'Click a page element.',
    })
    const assembled = await assemble(ctx, agent)
    const names = assembled.sections.map(section => section.name)
    expect(names).not.toContain('tool:browser_open')
    expect(names).toContain('tool:browser_click')
  })

  it('keeps a disabled stable tool out of the Code Mode SDK section', async () => {
    const { agent, ctx } = await setup(undefined, {
      alwaysVisible: ['browser_open', 'browser_click'],
      disabledTools: ['browser_open'],
    })
    ctx.systemPrompt.section({
      name: 'tools:sdk',
      order: 300,
      text: '// sdk stub',
    })
    const assembled = await assemble(ctx, agent)
    const sdk = assembled.sections.find(section => section.name === 'tools:sdk')
    expect(sdk?.text).toContain('tool_search:')
    expect(sdk?.text).toContain('browser_click:')
    expect(sdk?.text).not.toContain('browser_open:')
  })

  it('keeps a disabled tool out of dynamic activation', async () => {
    const { agent, ctx } = await setup(undefined, {
      mode: 'dynamic',
      disabledTools: ['browser_open'],
    })
    await preStep(ctx, agent, 1, 1)
    const search = await execute(ctx, agent, 'tool_search', { query: 'browser' }, 'dynamic-disabled')
    expect(search.isError).toBe(false)
    const value = search.isError
      ? { activeTools: [] as string[] }
      : search.value as { activeTools: string[] }
    expect(value.activeTools).toContain('browser_click')
    expect(value.activeTools).not.toContain('browser_open')
    const direct = await execute(ctx, agent, 'browser_open', {}, 'dynamic-disabled-direct')
    expect(direct.isError).toBe(true)
  })

  it('keeps the discovery tool available in dynamic mode when the list names it', async () => {
    const { agent, ctx } = await setup(undefined, {
      mode: 'dynamic',
      disabledTools: ['tool_search'],
    })
    await preStep(ctx, agent, 1, 1)
    const search = await execute(ctx, agent, 'tool_search', { query: 'browser' }, 'dynamic-fixed-search')
    expect(search.isError).toBe(false)
  })

  it('fails configuration with duplicate families or invalid limits', () => {
    expect(() => ProgressiveTools.resolveConfig({
      groups: [
        { id: 'same', include: ['a'] },
        { id: 'same', include: ['b'] },
      ],
    })).toThrow(/duplicate group id/)
    expect(() => ProgressiveTools.resolveConfig({
      activationGroupLimit: 2,
      maxActiveGroups: 1,
    })).toThrow(/must not exceed/)
    expect(() => ProgressiveTools.resolveConfig({ toolName: ' ' })).toThrow(/must not be empty/)
    expect(() => ProgressiveTools.resolveConfig({ groups: [{ id: 'empty', include: [] }] })).toThrow(/include must not be empty/)
    expect(() => ProgressiveTools.resolveConfig({ maxResults: 0 })).toThrow(/safe integer/)
    expect(() => ProgressiveTools.resolveConfig({ mode: 'unsupported' as 'dynamic' })).toThrow(/mode must/)
    expect(() => ProgressiveTools.resolveConfig({ toolName: 'same', dispatchToolName: 'same' })).toThrow(/must differ/)
    expect(() => ProgressiveTools.resolveConfig({
      groups: [{ id: 'browser', include: ['browser_*'] }],
      skillBindings: [{ skill: 'x', groups: ['missing'] }],
    })).toThrow(/unknown group/)
    expect(() => ProgressiveTools.resolveConfig({ disabledTools: [' '] })).toThrow(/must not be empty/)
    expect(() => ProgressiveTools.resolveConfig({ disabledTools: ['browser_*'] })).toThrow(/exact tool name/)
    expect(ProgressiveTools.resolveConfig({ disabledTools: ['run_code'] }).disabledTools).toEqual([])
  })
})

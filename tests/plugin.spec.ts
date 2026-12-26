import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { agentEvents, emitAgentEvent } from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { AttachmentId } from '@deepseek-ai/dsh-attachment'
import { HarnessError, ToolCallId, createToolResultMessage } from '@deepseek-ai/dsh-llm'
import { bindScopeParent, createScope } from '@deepseek-ai/dsh-scope'
import type { Scope } from '@deepseek-ai/dsh-scope'
import { SessionId, type Session } from '@deepseek-ai/dsh-session'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { createTestSession } from './support/session.js'
import { mountCore } from './support/runtime.js'
import { defineTool } from '@deepseek-ai/dsh-tools'
import * as ProgressiveTools from '../src/index.js'
import { DEFAULT_ALWAYS_VISIBLE, DEFAULT_CAPABILITY_SUMMARY_CHARACTERS } from '../src/config/defaults.js'
import type { Config as ProgressiveConfig } from '../src/index.js'
import { deferredToolsSection } from '../src/runtime/prompt.js'
import type { ToolCatalog } from '../src/types/index.js'
import { executeOne } from './support/execute-one.js'
import { createTemporaryHost, type TemporaryHost } from './support/host-package.js'

const signal = new AbortController().signal

async function withTemporaryHost(action: (host: TemporaryHost) => Promise<void>): Promise<void> {
  const host = createTemporaryHost()
  const previous = process.env.DSH_ROOT
  process.env.DSH_ROOT = host.root
  try {
    await action(host)
  } finally {
    if (previous === undefined) delete process.env.DSH_ROOT
    else process.env.DSH_ROOT = previous
    rmSync(host.root, { recursive: true, force: true })
  }
}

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
  beforePlugin?: (ctx: Context) => void,
) {
  const ctx = new Context()
  await mountCore(ctx)
  for (const name of ['browser_open', 'browser_click', 'db_query', 'skill', 'ask_user_question']) {
    ctx.tools.register(tool(name))
  }
  beforePlugin?.(ctx)
  const plugin = ctx.plugin(capture === undefined
    ? ProgressiveTools
    : {
        ...ProgressiveTools,
        apply(inner: Context, config: never) {
          capture(config as ProgressiveConfig)
          return ProgressiveTools.apply(inner, config)
        },
      }, {
    mode: ['stable-proxy'],
    groups: [
      { id: 'browser', include: ['browser_*'], description: 'Browser tools' },
      { id: 'database', include: ['db_*'], description: 'Database tools' },
    ],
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
  it('keeps the default visible tools on the first direct surface', async () => {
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

  it('tells the model to use the deferred list before guessing or claiming a missing capability', async () => {
    const { agent, ctx } = await setup()
    const assembled = await assemble(ctx, agent)
    const text = assembled.sections.find(section => section.name === 'dsh-progressive-tools:discovery')?.text ?? ''
    expect(text).toContain('Only the common tools are callable initially')
    expect(text).toContain('Deferred tools are listed by name below')
    expect(text).toContain('Use the deferred tool\'s exact name when the list names it; otherwise use task-oriented keywords')
    expect(text).toContain('Search before guessing, before saying a capability is missing or must be installed')
    expect(text).toContain('before declaring a capability class unavailable')
    expect(text).not.toContain('whole family')
    expect(text).toContain('do not search a name you invented just to confirm it exists')
    expect(text).not.toContain('should be refused without searching')
    const search = assembled.tools.find(schema => schema.name === 'tool_search')
    const searchParameters = search?.parameters as {
      properties?: Record<string, { description?: string }>
      required?: string[]
    } | undefined
    const description = search?.description ?? ''
    expect(description).toContain('Load deferred tool definitions by exact name')
    expect(description).not.toContain('Inspect the deferred catalog before answering')
    expect(searchParameters?.properties?.query?.description)
      .toContain('retry once with a short English equivalent')
    expect(searchParameters?.properties?.query?.description)
      .toContain("A deferred tool's exact name when the list names it")
    expect(searchParameters?.properties?.tool_schema?.description)
      .toContain('Include parameter descriptions')
    expect(searchParameters?.properties?.family?.description)
      .toContain('Show family members for each match')
    expect(Object.keys(searchParameters?.properties ?? {}).sort()).toEqual([
      'family',
      'query',
      'tool_schema',
    ])
    expect(searchParameters?.required).toEqual(['query'])
    expect(searchParameters?.properties).not.toHaveProperty('reload')
    const dispatchDescription = assembled.tools.find(schema => schema.name === 'tool_dispatch')?.description ?? ''
    expect(dispatchDescription).toContain('value is the target canonical value')
  })

  it('offers both direct calls and dispatch in native-call mode', async () => {
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'] })
    const assembled = await assemble(ctx, agent)
    const text = assembled.sections.find(section => section.name === 'dsh-progressive-tools:discovery')?.text ?? ''
    expect(text).toContain('call that tool directly on the next step; if a direct call is unavailable, dispatch the same exact name and arguments with tool_dispatch')
    expect(text).not.toContain('whole family')
    expect(text).toContain('must still be discovered before calling or dispatching')

    const search = assembled.tools.find(schema => schema.name === 'tool_search')
    expect(search?.description).toContain('Load deferred tool definitions by exact name')
    const dispatch = assembled.tools.find(schema => schema.name === 'tool_dispatch')
    expect(dispatch?.description).toContain('A schema-loaded tool may instead be called directly')
  })

  it('omits the family hint when family discovery is matched', async () => {
    const { agent, ctx } = await setup(undefined, { familyDiscovery: 'matched' })
    const assembled = await assemble(ctx, agent)
    const text = assembled.sections.find(section => section.name === 'dsh-progressive-tools:discovery')?.text ?? ''
    expect(text).toContain('before declaring a capability class unavailable')
    expect(text).not.toContain('whole family')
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
    expect(search.isError ? undefined : (search.value as { mode: string[] }).mode).toEqual(['stable-proxy'])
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

  it('exposes direct calls alongside the dispatcher and lists the deferred catalog', async () => {
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'] })
    const assembled = await assemble(ctx, agent)

    expect(assembled.tools.map(schema => schema.name).sort()).toEqual([
      'ask_user_question',
      'report',
      'skill',
      'tool_dispatch',
      'tool_search',
    ])
    expect(assembled.sections.find(section => section.name === 'dsh-progressive-tools:capabilities'))
      .toBeUndefined()
    const deferred = assembled.sections.find(section => section.name === 'dsh-progressive-tools:deferred-tools')?.text ?? ''
    expect(deferred).toContain('The following deferred tools are available via tool_search.')
    expect(deferred).toContain('\nbrowser_click\nbrowser_open\ndb_query\n')
    expect(deferred).toContain('When the step in front of you is one that an entry in this list is made for')
    expect(deferred).not.toContain('Before you answer from memory')
    expect(deferred).not.toContain('tool_search\n')
    expect(ctx.tools.getAll(agent).map(definition => definition.name)).toContain('tool_dispatch')
  })

  it('keeps parameter descriptions and family members opt-in on search results', async () => {
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'] })
    ctx.tools.register(defineTool({
      name: 'detailed_tool',
      description: 'Detailed tool fixture.',
      parameters: {
        options: {
          type: 'object',
          description: 'Options.',
          additionalProperties: false,
          required: true,
          properties: { limit: { type: 'integer', description: 'Limit.', required: true } },
        },
      },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async () => 'ran:detailed_tool',
    }))
    await assemble(ctx, agent)

    const compact = await execute(ctx, agent, 'tool_search', { query: 'detailed_tool' }, 'compact-tool')
    expect(compact.isError).toBe(false)
    if (compact.isError) return
    const compactText = compact.content.map(block => block.type === 'text' ? block.text : '').join('')
    expect(compactText).toContain('detailed_tool(options: object) — Detailed tool fixture.')
    expect(compactText).toContain('  options.limit: integer')
    expect(compactText).not.toContain('Options.')
    expect(compactText).not.toContain('Limit.')
    expect(compactText).not.toContain('family detailed_tool')

    const detailed = await execute(ctx, agent, 'tool_search', {
      query: 'detailed_tool',
      tool_schema: true,
      family: true,
    }, 'detailed-tool')
    expect(detailed.isError).toBe(false)
    if (detailed.isError) return
    const detailedText = detailed.content.map(block => block.type === 'text' ? block.text : '').join('')
    expect(detailedText).toContain('  options: object — Options.')
    expect(detailedText).toContain('  options.limit: integer — Limit.')
    expect(detailedText).toContain('family detailed_tool: detailed_tool*')
  })

  it('dispatches discovered tools in direct mode as well as calling them directly', async () => {
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'] })
    await assemble(ctx, agent)
    const undiscovered = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_open',
      arguments: {},
    }, 'direct-dispatch-undiscovered')
    expect(undiscovered.isError).toBe(true)
    expect(undiscovered.isError ? undiscovered.error.message : '').toContain('has not been discovered')

    const search = await execute(ctx, agent, 'tool_search', { query: 'browser navigation' }, 'direct-dispatch-search')
    expect(search.isError).toBe(false)
    const dispatched = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_open',
      arguments: {},
    }, 'direct-dispatch')
    expect(dispatched.isError).toBe(false)
    expect(dispatched.content).toEqual([{ type: 'text', text: 'ran:browser_open' }])
    const direct = await execute(ctx, agent, 'browser_open', {}, 'direct-call-still-works')
    expect(direct.isError).toBe(false)
    expect(direct.content).toEqual([{ type: 'text', text: 'ran:browser_open' }])
  })

  it('registers the result reader in direct mode when result budgeting is enabled', async () => {
    const { agent, ctx } = await setup(undefined, {
      mode: ['native-call'],
      resultBudget: true,
      resultBudgetCharacters: 500,
    })
    const assembled = await assemble(ctx, agent)
    expect(assembled.tools.map(schema => schema.name)).toContain('tool_result_read')
    expect(assembled.tools.map(schema => schema.name)).toContain('tool_dispatch')
  })

  it('loads full matches for direct calls while keeping family name-only siblings gated', async () => {
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'], maxResults: 1 })
    const first = await assemble(ctx, agent)
    const denied = await execute(ctx, agent, 'browser_open', {}, 'direct-denied')
    expect(denied.isError).toBe(true)
    expect(denied.isError ? denied.error.message : '')
      .toContain('load its definition, then call it directly or dispatch it with tool_dispatch')

    const search = await execute(ctx, agent, 'tool_search', { query: 'browser navigation' }, 'direct-search')
    expect(search.isError).toBe(false)
    const value = search.isError
      ? undefined
      : search.value as {
          mode: string[]
          matches: { name: string; loaded: string }[]
          families: { tools: { name: string; contract: string }[] }[]
          directCallableTools: string[]
        }
    expect(value?.mode).toEqual(['native-call'])
    expect(value?.matches).toHaveLength(1)
    expect(value?.directCallableTools).toEqual([value?.matches[0]?.name])
    expect(search.isError ? undefined : (search.meta as { directCallableTools: string[] }).directCallableTools)
      .toEqual([value?.matches[0]?.name])
    expect(value?.families[0]?.tools.some(tool => tool.contract === 'name-only')).toBe(true)

    const loaded = await execute(ctx, agent, value!.matches[0]!.name, {}, 'direct-call')
    expect(loaded.isError).toBe(false)
    expect(loaded.content).toEqual([{ type: 'text', text: `ran:${value!.matches[0]!.name}` }])

    const sibling = value?.matches[0]?.name === 'browser_open' ? 'browser_click' : 'browser_open'
    const deniedSibling = await execute(ctx, agent, sibling, {}, 'direct-sibling')
    expect(deniedSibling.isError).toBe(true)
    expect(deniedSibling.isError ? deniedSibling.error.message : '')
      .toContain('load its definition, then call it directly or dispatch it with tool_dispatch')

    const second = await assemble(ctx, agent)
    expect(second.tools).toEqual(first.tools)
    expect(second.sections).toEqual(first.sections)

    const exact = await execute(ctx, agent, 'tool_search', { query: sibling }, 'direct-exact')
    expect(exact.isError).toBe(false)
    expect(exact.isError ? undefined : (exact.value as { directCallableTools: string[] }).directCallableTools)
      .toEqual([value?.matches[0]?.name, sibling].sort())
    const siblingCall = await execute(ctx, agent, sibling, {}, 'direct-sibling-loaded')
    expect(siblingCall.isError).toBe(false)
  })

  it('loads multiple full matches in direct mode', async () => {
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'], maxResults: 2 })
    const first = await assemble(ctx, agent)

    const search = await execute(ctx, agent, 'tool_search', { query: 'browser' }, 'direct-both')
    expect(search.isError).toBe(false)
    const value = search.isError
      ? undefined
      : search.value as { action: string; matches: { name: string }[]; directCallableTools: string[] }
    expect(value?.action).toBe('search')
    expect(value?.matches.map(match => match.name).sort()).toEqual(['browser_click', 'browser_open'])
    expect(value?.directCallableTools).toEqual(['browser_click', 'browser_open'])
    for (const name of ['browser_click', 'browser_open']) {
      expect((await execute(ctx, agent, name, {}, `direct-load-${name}`)).isError).toBe(false)
    }
    const second = await assemble(ctx, agent)
    expect(second.tools).toEqual(first.tools)
    expect(second.sections).toEqual(first.sections)
  })

  it('keeps disabled tools out of direct-callable names and rejects them', async () => {
    const { agent, ctx } = await setup(undefined, {
      mode: ['native-call'],
      disabledTools: ['browser_open'],
    })
    await assemble(ctx, agent)
    const search = await execute(ctx, agent, 'tool_search', { query: 'browser' }, 'direct-disabled')
    expect(search.isError).toBe(false)
    const value = search.isError
      ? undefined
      : search.value as { directCallableTools: string[]; matches: { name: string }[] }
    expect(value?.matches.map(match => match.name)).not.toContain('browser_open')
    expect(value?.directCallableTools).not.toContain('browser_open')
    const denied = await execute(ctx, agent, 'browser_open', {}, 'direct-disabled-call')
    expect(denied.isError).toBe(true)
    expect(denied.isError ? denied.error.message : '').toContain('not available')
  })

  it('filters newly disabled and removed tools from direct-callable names', async () => {
    let live: object | undefined
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'] }, config => {
      live = Reflect.get(config as object, 'disabledTools') as object
    })
    await assemble(ctx, agent)
    const search = await execute(ctx, agent, 'tool_search', { query: 'browser' }, 'direct-filter-search')
    expect(search.isError).toBe(false)
    expect(search.isError ? [] : (search.value as { directCallableTools: string[] }).directCallableTools)
      .toEqual(['browser_click', 'browser_open'])
    if (live === undefined) throw new Error('volatile disabled config reference missing')

    writeVolatile(live, ['browser_open'])
    await assemble(ctx, agent)
    const hidden = await execute(ctx, agent, 'tool_search', { query: 'browser' }, 'direct-filter-hidden')
    expect(hidden.isError ? undefined : (hidden.value as { directCallableTools: string[] }).directCallableTools)
      .toEqual(['browser_click'])
    expect((await execute(ctx, agent, 'browser_open', {}, 'direct-filter-disabled-call')).isError).toBe(true)

    writeVolatile(live, [])
    await assemble(ctx, agent)
    const restored = await execute(ctx, agent, 'tool_search', { query: 'browser' }, 'direct-filter-restored')
    expect(restored.isError ? undefined : (restored.value as { directCallableTools: string[] }).directCallableTools)
      .toEqual(['browser_click', 'browser_open'])

    const dispose = ctx.tools.register(tool('ephemeral_tool'))
    await assemble(ctx, agent)
    const loaded = await execute(ctx, agent, 'tool_search', { query: 'ephemeral_tool' }, 'direct-filter-ephemeral')
    expect(loaded.isError ? [] : (loaded.value as { directCallableTools: string[] }).directCallableTools)
      .toContain('ephemeral_tool')
    dispose()
    await assemble(ctx, agent)
    const removed = await execute(ctx, agent, 'tool_search', { query: 'browser' }, 'direct-filter-removed')
    expect(removed.isError ? undefined : (removed.value as { directCallableTools: string[] }).directCallableTools)
      .toEqual(['browser_click', 'browser_open'])
  })

  it('makes Skill-bound tools directly callable without a search', async () => {
    const { agent, ctx } = await setup(undefined, {
      mode: ['native-call'],
      skillBindings: [{ skill: 'browser-operations', groups: ['browser'] }],
    })
    await assemble(ctx, agent)
    expect((await execute(ctx, agent, 'browser_open', {}, 'skill-direct-before')).isError).toBe(true)
    const skill = await execute(ctx, agent, 'skill', { name: 'browser-operations' }, 'skill-direct')
    expect(skill.isError).toBe(false)
    expect((await execute(ctx, agent, 'browser_open', {}, 'skill-direct-open')).isError).toBe(false)
    expect((await execute(ctx, agent, 'browser_click', {}, 'skill-direct-click')).isError).toBe(false)
  })

  it('denies a Skill-bound tool that disappears from the agent view', async () => {
    let visible = true
    const target = tool('skill_target')
    const registry = {
      get: (name: string, scope?: unknown) =>
        name === 'skill_target' && (scope === undefined || visible) ? target : undefined,
      getAll: (scope?: unknown) => scope === undefined || visible ? [target] : [],
    }
    const { agent, ctx } = await setup(undefined, {
      mode: ['native-call'],
      groups: [{ id: 'skill-group', include: ['skill_*'] }],
      skillBindings: [{ skill: 'skill-operations', groups: ['skill-group'] }],
    }, undefined, context => {
      context.tools.include(registry)
    })

    await assemble(ctx, agent)
    const skill = await execute(ctx, agent, 'skill', { name: 'skill-operations' }, 'skill-hide-bind')
    expect(skill.isError).toBe(false)
    expect((await execute(ctx, agent, 'skill_target', {}, 'skill-hide-visible')).isError).toBe(false)

    visible = false
    const denied = await execute(ctx, agent, 'skill_target', {}, 'skill-hide-denied')
    expect(denied.isError).toBe(true)
    expect(denied.isError ? denied.error.message : '').toContain('not available on this agent')
  })

  it('refreshes an injected direct-call definition after the same name is re-registered', async () => {
    const replacement = (value: string) => defineTool({
      name: 'replaced_tool',
      description: 'replaced_tool fixture',
      parameters: {},
      output: {
        schema: { type: 'string' },
        render: (_args, result) => [{ type: 'text', text: result }],
      },
      execute: async () => value,
    })
    let dispose!: () => void
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'] }, undefined, context => {
      dispose = context.tools.register(replacement('v1'))
    })

    await assemble(ctx, agent)
    const search = await execute(ctx, agent, 'tool_search', { query: 'replaced_tool' }, 'replace-search')
    expect(search.isError).toBe(false)
    const first = await execute(ctx, agent, 'replaced_tool', {}, 'replace-v1')
    expect(first.isError).toBe(false)
    expect(first.content).toEqual([{ type: 'text', text: 'v1' }])

    dispose()
    dispose = ctx.tools.register(replacement('v2'))
    await assemble(ctx, agent)
    const second = await execute(ctx, agent, 'replaced_tool', {}, 'replace-v2')
    expect(second.isError).toBe(false)
    expect(second.content).toEqual([{ type: 'text', text: 'v2' }])
  })

  it('does not re-inject equivalent fresh definitions on every prepare', async () => {
    let calls = 0
    const fresh = () => tool('fresh_tool')
    const registry = {
      get: (name: string) => name === 'fresh_tool' ? fresh() : undefined,
      getAll: () => [fresh()],
    }
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'] }, undefined, context => {
      context.tools.include(registry)
    }, context => {
      const original = context.tools.setInjected.bind(context.tools)
      context.tools.setInjected = (target, names) => {
        calls += 1
        return original(target, names)
      }
    })

    await assemble(ctx, agent)
    const search = await execute(ctx, agent, 'tool_search', { query: 'fresh_tool' }, 'fresh-search')
    expect(search.isError).toBe(false)
    const afterSearch = calls
    expect(afterSearch).toBeGreaterThan(0)
    expect((await execute(ctx, agent, 'fresh_tool', {}, 'fresh-direct-1')).isError).toBe(false)
    await assemble(ctx, agent)
    expect(calls).toBe(afterSearch)
  })

  it('denies a direct call when the host reports the injected name as unresolved', async () => {
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'] }, undefined, undefined, context => {
      const original = context.tools.setInjected.bind(context.tools)
      context.tools.setInjected = (target, names) => {
        const dispose = original(target, names)
        Object.defineProperty(dispose, 'resolved', { value: [], configurable: true })
        return dispose
      }
    })

    await assemble(ctx, agent)
    const search = await execute(ctx, agent, 'tool_search', { query: 'browser_open' }, 'unresolved-search')
    expect(search.isError).toBe(false)
    const denied = await execute(ctx, agent, 'browser_open', {}, 'unresolved-direct')
    expect(denied.isError).toBe(true)
    expect(denied.isError ? denied.error.message : '').toContain('not available on this agent')
  })

  it('restores direct-callable names from search metadata', async () => {
    const session = createTestSession(SessionId('stable-direct-restored-meta'))
    const callId = ToolCallId('stable-direct-restore-search')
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
        protocol: 'dsh-progressive-tools/v3',
        discoveredTools: ['browser_click', 'browser_open'],
        directCallableTools: ['browser_open'],
        definitions: [],
        omittedDefinitionTokens: 0,
        estimatedSavedTokens: 0,
      },
    }, { surfaceOp: 'append' })
    session.append('step/end', { turn: 1, step: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const { agent, ctx } = await setup(session, { mode: ['native-call'] })
    await assemble(ctx, agent)
    expect((await execute(ctx, agent, 'browser_open', {}, 'direct-restored-call')).isError).toBe(false)
    const denied = await execute(ctx, agent, 'browser_click', {}, 'direct-restored-denied')
    expect(denied.isError).toBe(true)
    expect(denied.isError ? denied.error.message : '')
      .toContain('load its definition, then call it directly or dispatch it with tool_dispatch')
  })

  it('directly calls tools registered in an ancestor scope', async () => {
    const { agent, ctx } = await setup(undefined, { mode: ['native-call'] })
    const presetKey = {}
    await ctx.plugin(Object.assign((inner: Context) => {
      createScope(inner, presetKey).ctx.tools.register(tool('preset_tool'))
    }, { inject: ['tools'] }))
    bindScopeParent(agent, presetKey)
    ctx.tools.register(tool('late_tool'))
    await assemble(ctx, agent)

    const search = await execute(ctx, agent, 'tool_search', { query: 'preset tool' }, 'ancestor-direct-search')
    expect(search.isError).toBe(false)
    expect(search.isError ? [] : (search.value as { matches: { name: string }[] }).matches.map(match => match.name))
      .toContain('preset_tool')
    const direct = await execute(ctx, agent, 'preset_tool', {}, 'ancestor-direct-call')
    expect(direct.isError).toBe(false)
    expect(direct.content).toEqual([{ type: 'text', text: 'ran:preset_tool' }])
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

  it('keeps agent-scope tools directly callable instead of deferring them', async () => {
    const { agent, ctx } = await setup()
    const assembled = await assemble(ctx, agent)
    expect(assembled.tools.map(schema => schema.name)).toContain('report')

    const direct = await execute(ctx, agent, 'report', {}, 'own-scope-direct')
    expect(direct.isError).toBe(false)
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

  it('drops a per-agent deferred tool that disappears without a tools/change event and restores it when ready', async () => {
    let ready = true
    const webFetch = tool('web_fetch')
    const registry = {
      get: (name: string, scope?: unknown) =>
        name === 'web_fetch' && (scope === undefined || ready) ? webFetch : undefined,
      getAll: (scope?: unknown) => scope === undefined || ready ? [webFetch] : [],
    }
    const { agent, ctx } = await setup(undefined, { mode: ['stable-proxy', 'native-call'] }, undefined, context => {
      context.tools.include(registry)
    })

    const firstAssembled = await assemble(ctx, agent)
    const firstDeferred = firstAssembled.sections
      .find(section => section.name === 'dsh-progressive-tools:deferred-tools')?.text ?? ''
    expect(firstDeferred).toContain('web_fetch')
    const first = await execute(ctx, agent, 'tool_search', { query: 'web_fetch' }, 'conditional-fetch-first')
    expect(first.isError).toBe(false)
    expect(first.isError ? [] : (first.value as { directCallableTools: string[] }).directCallableTools)
      .toContain('web_fetch')
    expect((await execute(ctx, agent, 'web_fetch', {}, 'conditional-fetch-direct')).isError).toBe(false)

    ready = false
    const hidden = await execute(ctx, agent, 'tool_search', { query: 'web_fetch' }, 'conditional-fetch-hidden')
    expect(hidden.isError).toBe(false)
    expect(hidden.isError ? [] : (hidden.value as { matches: { name: string }[] }).matches.map(match => match.name))
      .not.toContain('web_fetch')
    expect(hidden.isError ? [] : (hidden.value as { directCallableTools: string[] }).directCallableTools)
      .not.toContain('web_fetch')
    const hiddenAssembled = await assemble(ctx, agent)
    expect(hiddenAssembled.sections
      .find(section => section.name === 'dsh-progressive-tools:deferred-tools')?.text ?? '')
      .not.toContain('web_fetch')

    const denied = await execute(ctx, agent, 'web_fetch', {}, 'conditional-fetch-denied')
    expect(denied.isError).toBe(true)
    expect(denied.isError ? denied.error.message : '').toContain('not available on this agent')
    const dispatched = await execute(ctx, agent, 'tool_dispatch', { tool: 'web_fetch', arguments: {} }, 'conditional-fetch-dispatch')
    expect(dispatched.isError).toBe(true)
    expect(dispatched.isError ? dispatched.error.message : '').toContain('not available on this agent')

    ready = true
    const restored = await execute(ctx, agent, 'tool_search', { query: 'web_fetch' }, 'conditional-fetch-restored')
    expect(restored.isError).toBe(false)
    expect(restored.isError ? [] : (restored.value as { directCallableTools: string[] }).directCallableTools)
      .toContain('web_fetch')
    const restoredAssembled = await assemble(ctx, agent)
    expect(restoredAssembled.sections
      .find(section => section.name === 'dsh-progressive-tools:deferred-tools')?.text ?? '')
      .toContain('web_fetch')
    expect((await execute(ctx, agent, 'web_fetch', {}, 'conditional-fetch-restored-direct')).isError).toBe(false)
  })

  it('denies a stable tool that disappears from the agent view without tools/change', async () => {
    let ready = true
    const webSearch = tool('web_search')
    const registry = {
      get: (name: string, scope?: unknown) =>
        name === 'web_search' && (scope === undefined || ready) ? webSearch : undefined,
      getAll: (scope?: unknown) => scope === undefined || ready ? [webSearch] : [],
    }
    const { agent, ctx } = await setup(undefined, { alwaysVisible: ['web_search'] }, undefined, context => {
      context.tools.include(registry)
    })

    expect((await execute(ctx, agent, 'web_search', {}, 'stable-tool-visible')).isError).toBe(false)
    const visibleDispatch = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'web_search', arguments: {},
    }, 'stable-tool-visible-dispatch')
    expect(visibleDispatch.isError).toBe(true)
    expect(visibleDispatch.isError ? visibleDispatch.error.message : '').toContain('already visible')

    ready = false
    const denied = await execute(ctx, agent, 'web_search', {}, 'stable-tool-hidden')
    expect(denied.isError).toBe(true)
    expect(denied.isError ? denied.error.message : '').toContain('not available on this agent')
    const hiddenDispatch = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'web_search', arguments: {},
    }, 'stable-tool-hidden-dispatch')
    expect(hiddenDispatch.isError).toBe(true)
    expect(hiddenDispatch.isError ? hiddenDispatch.error.message : '').toContain('not available on this agent')
    expect(hiddenDispatch.isError ? hiddenDispatch.error.message : '').not.toContain('already visible')
  })

  it('denies a discovered name-only sibling that disappears from the agent view', async () => {
    let betaVisible = true
    const alpha = tool('family_alpha')
    const beta = tool('family_beta')
    const registry = {
      get: (name: string, scope?: unknown) =>
        name === 'family_alpha'
          ? alpha
          : name === 'family_beta' && (scope === undefined || betaVisible) ? beta : undefined,
      getAll: (scope?: unknown) => [alpha, ...(scope === undefined || betaVisible ? [beta] : [])],
    }
    const { agent, ctx } = await setup(undefined, {
      mode: ['native-call'],
      groups: [{ id: 'family', include: ['family_*'] }],
    }, undefined, context => {
      context.tools.include(registry)
    })

    await assemble(ctx, agent)
    const search = await execute(ctx, agent, 'tool_search', { query: 'family_alpha' }, 'family-hide-search')
    expect(search.isError).toBe(false)
    const value = search.isError
      ? undefined
      : search.value as { directCallableTools: string[]; matches: { name: string }[] }
    expect(value?.matches.map(match => match.name)).toContain('family_alpha')
    expect(value?.directCallableTools).toContain('family_alpha')
    expect(value?.directCallableTools).not.toContain('family_beta')

    betaVisible = false
    const denied = await execute(ctx, agent, 'family_beta', {}, 'family-hide-denied')
    expect(denied.isError).toBe(true)
    expect(denied.isError ? denied.error.message : '').toContain('not available on this agent')
  })

  it('hides a deferred tool only for the agent whose route is not ready', async () => {
    const hidden = new WeakSet<object>()
    const webFetch = tool('web_fetch')
    const registry = {
      get: (name: string, scope?: object) =>
        name === 'web_fetch' && (scope === undefined || !hidden.has(scope)) ? webFetch : undefined,
      getAll: (scope?: object) => scope === undefined || !hidden.has(scope) ? [webFetch] : [],
    }
    const { agent: agentA, ctx } = await setup(undefined, { mode: ['native-call'] }, undefined, context => {
      context.tools.include(registry)
    })
    const sessionB = createTestSession(SessionId('progressive-agent-b'))
    const agentB = {} as Agent
    let scopeB!: Scope
    await ctx.plugin(Object.assign((inner: Context) => {
      scopeB = createScope(inner, agentB)
    }, { inject: ['tools', 'systemPrompt'] }))
    Object.assign(agentB, {
      id: sessionB.id,
      session: sessionB,
      ctx: scopeB.ctx,
    })
    emitAgentEvent(ctx, agentB, 'agent/created', { source: 'startup' })

    await assemble(ctx, agentA)
    await assemble(ctx, agentB)
    expect((await execute(ctx, agentA, 'tool_search', { query: 'web_fetch' }, 'isolation-a-visible')).isError).toBe(false)
    expect((await execute(ctx, agentB, 'tool_search', { query: 'web_fetch' }, 'isolation-b-visible')).isError).toBe(false)

    hidden.add(agentA)
    const aSearch = await execute(ctx, agentA, 'tool_search', { query: 'web_fetch' }, 'isolation-a-hidden')
    expect(aSearch.isError ? [] : (aSearch.value as { matches: { name: string }[] }).matches.map(match => match.name))
      .not.toContain('web_fetch')
    const bSearch = await execute(ctx, agentB, 'tool_search', { query: 'web_fetch' }, 'isolation-b-still-visible')
    expect(bSearch.isError ? [] : (bSearch.value as { matches: { name: string }[] }).matches.map(match => match.name))
      .toContain('web_fetch')
    expect((await execute(ctx, agentB, 'web_fetch', {}, 'isolation-b-direct')).isError).toBe(false)
  })

  it('does not promote an exact alwaysVisible tool registered after the freeze', async () => {
    const { agent, ctx } = await setup(undefined, { alwaysVisible: ['late_exact'] })
    await assemble(ctx, agent)
    ctx.tools.register(tool('late_exact'))

    const assembled = await assemble(ctx, agent)
    expect(assembled.tools.map(schema => schema.name)).not.toContain('late_exact')
    const found = await execute(ctx, agent, 'tool_search', { query: 'late_exact' }, 'late-exact-search')
    expect(found.isError ? [] : (found.value as { matches: { name: string }[] }).matches.map(match => match.name))
      .toContain('late_exact')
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

  it('requires discovery before dispatch and recovers through an exact-name search', async () => {
    const { agent, ctx } = await setup()
    await assemble(ctx, agent)

    const denied = await execute(ctx, agent, 'tool_dispatch', { tool: 'db_query', arguments: {} }, 'undiscovered-dispatch')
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
      meta: { protocol: 'dsh-progressive-tools/v3', discoveredTools: ['browser_click'] },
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

  it('makes Skill-bound tools dispatchable without a search', async () => {
    const { agent, ctx } = await setup(undefined, {
      skillBindings: [{ skill: 'browser-operations', groups: ['browser'] }],
    })
    await assemble(ctx, agent)
    const before = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_open',
      arguments: {},
    }, 'skill-stable-before')
    expect(before.isError).toBe(true)
    await execute(ctx, agent, 'skill', { name: 'browser-operations' }, 'skill')
    const open = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_open',
      arguments: {},
    }, 'skill-stable-open')
    expect(open.isError).toBe(false)
    const click = await execute(ctx, agent, 'tool_dispatch', {
      tool: 'browser_click',
      arguments: {},
    }, 'skill-stable-click')
    expect(click.isError).toBe(false)
  })

  it('contains invalid search calls and releases state on agent disposal', async () => {
    const { agent, ctx } = await setup()
    await assemble(ctx, agent)

    expect((await execute(ctx, agent, 'tool_search', {}, 'empty-query')).isError).toBe(true)
    expect((await execute(ctx, agent, 'tool_search', { query: '   ' }, 'whitespace-query')).isError).toBe(true)
    expect((await executeOne(ctx, {
      signal,
      callId: ToolCallId('unscoped'),
      name: 'tool_search',
      arguments: { query: 'browser' },
    })).isError).toBe(true)

    agentEvents(ctx, agent).emit('agent/disposed', {})
    expect(ctx.tools.getAll().map(definition => definition.name)).toContain('db_query')
  })

  it('hides a disabled tool from the request, search, dispatch, and direct calls', async () => {
    const { agent, ctx } = await setup(undefined, {
      disabledTools: ['browser_open'],
    })
    const assembled = await assemble(ctx, agent)
    expect(assembled.tools.map(schema => schema.name)).not.toContain('browser_open')

    const search = await execute(ctx, agent, 'tool_search', { query: 'browser_open' }, 'disabled-search')
    expect(search.isError).toBe(false)
    expect(search.isError ? [] : (search.value as { matches: { name: string }[] }).matches).toEqual([])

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

  it('drops disabled tools from the native-call deferred list', async () => {
    const { agent, ctx } = await setup(undefined, {
      mode: ['native-call'],
      disabledTools: ['db_query'],
    })
    const assembled = await assemble(ctx, agent)
    const deferred = assembled.sections.find(section => section.name === 'dsh-progressive-tools:deferred-tools')?.text ?? ''
    expect(deferred).toContain('browser_click')
    expect(deferred).toContain('browser_open')
    expect(deferred).not.toContain('db_query')
  })

  it('shortens an oversized deferred list with an omitted count', () => {
    const names = Array.from({ length: 30 }, (_, index) => `deferred_tool_${String(index).padStart(2, '0')}`)
    const catalog = {
      tools: new Map(names.map(name => [name, {
        name,
        description: '',
        parameters: {},
        estimatedTokens: 0,
        searchText: name,
      }])),
      groups: new Map(),
      toolToGroup: new Map(),
      totalEstimatedTokens: 0,
    } as ToolCatalog
    const text = deferredToolsSection(catalog, 400, 'tool_search')
    const [list] = text.split('\n\nWhen the step')
    expect(list?.length).toBeLessThanOrEqual(400)
    expect(list).toContain('This list is shortened to save room:')
    expect(list).toMatch(/This list is shortened to save room: \d+ deferred tools are not shown\./)
    expect(list).toContain('deferred_tool_00')
    expect(list).not.toContain('deferred_tool_29')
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

  it('fails configuration with duplicate families or invalid limits', () => {
    expect(() => ProgressiveTools.resolveConfig({
      groups: [
        { id: 'same', include: ['a'] },
        { id: 'same', include: ['b'] },
      ],
    })).toThrow(/duplicate group id/)
    expect(() => ProgressiveTools.resolveConfig({ toolName: ' ' })).toThrow(/must not be empty/)
    expect(() => ProgressiveTools.resolveConfig({ groups: [{ id: 'empty', include: [] }] })).toThrow(/include must not be empty/)
    expect(() => ProgressiveTools.resolveConfig({ maxResults: 0 })).toThrow(/safe integer/)
    expect(() => ProgressiveTools.resolveConfig({ mode: ['unsupported'] as never })).toThrow(/mode must/)
    expect(() => ProgressiveTools.resolveConfig({ toolName: 'same', dispatchToolName: 'same' })).toThrow(/must differ/)
    expect(() => ProgressiveTools.resolveConfig({
      groups: [{ id: 'browser', include: ['browser_*'] }],
      skillBindings: [{ skill: 'x', groups: ['missing'] }],
    })).toThrow(/unknown group/)
    expect(() => ProgressiveTools.resolveConfig({ disabledTools: [' '] })).toThrow(/must not be empty/)
    expect(() => ProgressiveTools.resolveConfig({ disabledTools: ['browser_*'] })).toThrow(/exact tool name/)
    expect(ProgressiveTools.resolveConfig({ disabledTools: ['run_code'] }).disabledTools).toEqual([])
    expect(ProgressiveTools.resolveConfig({}).autoPatchHost).toBe(true)
    expect(ProgressiveTools.resolveConfig({ autoPatchHost: false }).autoPatchHost).toBe(false)
    expect(ProgressiveTools.resolveConfig({}).mode).toEqual(['stable-proxy', 'native-call'])
    expect(ProgressiveTools.resolveConfig({ mode: ['stable-proxy', 'native-call'] }).mode)
      .toEqual(['stable-proxy', 'native-call'])
    expect(() => ProgressiveTools.resolveConfig({ mode: ['hybrid'] as never })).toThrow(/mode must/)
    expect(() => ProgressiveTools.resolveConfig({ mode: ['direct-calls'] as never })).toThrow(/mode must/)
    expect(() => ProgressiveTools.resolveConfig({ mode: [] as never })).toThrow(/mode must/)
    expect(() => ProgressiveTools.resolveConfig({ mode: 'native-call' as never })).toThrow(/mode must/)
    expect(() => ProgressiveTools.Config({ mode: ['hybrid'] as never })).toThrow()
    expect(ProgressiveTools.resolveConfig({ mode: ['stable-proxy'] }).mode).toEqual(['stable-proxy'])
    expect(ProgressiveTools.resolveConfig(ProgressiveTools.Config({})).mode)
      .toEqual(['stable-proxy', 'native-call'])
    expect(Reflect.has(ProgressiveTools.resolveConfig({}), 'directCalls')).toBe(false)
    expect(() => ProgressiveTools.resolveConfig({ mode: ['dynamic'] as never })).toThrow(/mode must/)
    expect(ProgressiveTools.resolveConfig({ requireDiscovery: false }).mode)
      .toEqual(['stable-proxy', 'native-call'])
    expect(() => ProgressiveTools.resolveConfig({ legacyResults: true })).toThrow(/legacyResults.*stable-proxy/)
    expect(ProgressiveTools.resolveConfig({ mode: ['stable-proxy'], requireDiscovery: false }).mode)
      .toEqual(['stable-proxy'])
    expect(ProgressiveTools.resolveConfig({ mode: ['stable-proxy'], legacyResults: true }).mode)
      .toEqual(['stable-proxy'])
  })

  it('requires the host direct-call admission API when automatic patching is disabled', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    Object.defineProperty(ctx.tools, 'setInjected', { value: undefined, configurable: true })
    await expect(ctx.plugin(ProgressiveTools, { mode: ['native-call'], autoPatchHost: false }))
      .rejects.toThrow(/setInjected/)
  })

  it('rejects a host with the marker-2 admission contract', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    Object.defineProperty(ctx.tools, 'stableDirectVersion', { value: 2, configurable: true })
    await expect(ctx.plugin(ProgressiveTools, { mode: ['native-call'], autoPatchHost: false }))
      .rejects.toThrow(/current ToolsService\.setInjected admission contract/)
  })

  it('applies the bundled host patch automatically when direct calls need it', async () => {
    await withTemporaryHost(async host => {
      const ctx = new Context()
      await mountCore(ctx)
      Object.defineProperty(ctx.tools, 'setInjected', { value: undefined, configurable: true })
      let message = ''
      try {
        await ctx.plugin(ProgressiveTools, { mode: ['native-call'] })
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }
      expect(message).toMatch(/restart DSH/i)
      expect(message).toMatch(/Backup: .*\.stable-direct-backup-/i)
      expect(readFileSync(join(host.tools, 'lib', 'index.js'), 'utf8')).toContain('setInjected')
    })
  })

  it('finds the host from the DSH profile install anchor without DSH_ROOT', async () => {
    await withTemporaryHost(async host => {
      const previousRoot = process.env.DSH_ROOT
      const previousInstall = process.env.DSH_INSTALL_DIR
      const previousHome = process.env.DSH_HOME
      delete process.env.DSH_ROOT
      delete process.env.DSH_INSTALL_DIR
      process.env.DSH_HOME = host.root
      try {
        const ctx = new Context()
        await mountCore(ctx)
        Object.defineProperty(ctx.tools, 'setInjected', { value: undefined, configurable: true })
        ctx.provide('profileContext' as never, {
          installAnchor: join(host.root, 'package.json'),
        } as never)
        await expect(ctx.plugin(ProgressiveTools, { mode: ['native-call'] })).rejects.toThrow(/restart DSH/i)
        expect(readFileSync(join(host.tools, 'lib', 'index.js'), 'utf8')).toContain('setInjected')
      } finally {
        if (previousRoot === undefined) delete process.env.DSH_ROOT
        else process.env.DSH_ROOT = previousRoot
        if (previousInstall === undefined) delete process.env.DSH_INSTALL_DIR
        else process.env.DSH_INSTALL_DIR = previousInstall
        if (previousHome === undefined) delete process.env.DSH_HOME
        else process.env.DSH_HOME = previousHome
      }
    })
  })

  it('does not patch the host when it already exposes the admission API', async () => {
    await withTemporaryHost(async host => {
      const ctx = new Context()
      await mountCore(ctx)
      await ctx.plugin(ProgressiveTools, { mode: ['native-call'] })
      expect(readFileSync(join(host.tools, 'lib', 'index.js'), 'utf8')).not.toContain('setInjected')
    })
  })

  it('does not patch the host when direct calls are not used', async () => {
    await withTemporaryHost(async host => {
      const ctx = new Context()
      await mountCore(ctx)
      await ctx.plugin(ProgressiveTools, { mode: ['stable-proxy'] })
      expect(readFileSync(join(host.tools, 'lib', 'index.js'), 'utf8')).not.toContain('setInjected')
    })
  })

  it('reports an automatic host patch failure with the API requirement', async () => {
    await withTemporaryHost(async host => {
      rmSync(host.tools, { recursive: true, force: true })
      const ctx = new Context()
      await mountCore(ctx)
      Object.defineProperty(ctx.tools, 'setInjected', { value: undefined, configurable: true })
      await expect(ctx.plugin(ProgressiveTools, { mode: ['native-call'] }))
        .rejects.toThrow(/setInjected.*automatic host patch failed/i)
    })
  })
})

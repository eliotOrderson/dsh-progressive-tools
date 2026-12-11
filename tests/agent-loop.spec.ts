import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import LlmRuntime, {
  ToolCallId,
  createUserMessage,
} from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { bindScopeParent, createScope } from '@deepseek-ai/dsh-scope'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import SessionProjection from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'
import * as ProgressiveTools from '../src/index.js'
import { executeOne } from './support/execute-one.js'
import * as NativeExecutor from '@deepseek-ai/dsh-tool-executor-native'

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

function oneStopResponse(): AsyncIterable<StreamChunk> {
  return (async function* () {
    yield { type: 'finish', reason: { kind: 'stop' } }
  })()
}

function writeVolatile(ref: object, value: unknown): void {
  const key = Object.getOwnPropertySymbols(ref).find(symbol => symbol.description === 'cosmokit.volatile.write')
  if (key === undefined) throw new Error('volatile write method missing')
  Reflect.apply(Reflect.get(ref, key) as (value: unknown) => void, ref, [value])
}

function searchMatches(result: { value?: unknown }): string[] {
  const value = result.value as { matches?: { name: string }[] } | undefined
  return value?.matches?.map(match => match.name) ?? []
}

function systemOf(request: GenerateOptions | undefined): string {
  const message = request?.messages[0]
  expect(message?.role).toBe('system')
  const text = message?.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('') ?? ''
  expect(text).toContain('tool_search')
  return text
}

describe('AgentLoop request integration', () => {
  it('sends a minimal first request and preserves the exact tool prefix after discovery', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeExecutor)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjection)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(LlmRuntime)
    for (const name of ['browser_open', 'browser_click', 'db_query', 'skill', 'ask_user_question']) {
      ctx.tools.register(fixtureTool(name))
    }
    await ctx.plugin(ProgressiveTools, {
      groups: [
        { id: 'browser', include: ['browser_*'], description: 'Browser tools' },
        { id: 'database', include: ['db_*'], description: 'Database tools' },
      ],
    })
    await ctx.plugin(AgentLoop, { agents: [] })

    const requests: GenerateOptions[] = []
    ctx.on('llm/stream', (options) => {
      requests.push(options)
      return oneStopResponse()
    })

    const agent = await ctx.agentLoop.create(SessionId('request-integration'), {
      provider: 'fixture',
      model: 'fixture',
    })
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'open a browser page' }],
      source: { kind: 'user' },
    }))
    await agent.whenIdle()

    expect(requests).toHaveLength(1)
    expect(requests[0]?.tools?.map(tool => tool.name).sort()).toEqual([
      'ask_user_question',
      'skill',
      'tool_dispatch',
      'tool_search',
    ])

    const search = await executeOne(ctx, {
      signal,
      callId: ToolCallId('integration-search'),
      name: 'tool_search',
      arguments: { query: 'browser navigation' },
      agent,
    })
    expect(search.isError).toBe(false)
    expect(searchMatches(search)).toContain('browser_open')

    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'continue' }],
      source: { kind: 'user' },
    }))
    await agent.whenIdle()

    expect(requests).toHaveLength(2)
    expect(JSON.stringify(requests[1]?.tools)).toBe(JSON.stringify(requests[0]?.tools))
    expect(systemOf(requests[1])).toBe(systemOf(requests[0]))

    // A status listing and the family-wide discovery it precedes must not
    // write back into the stable prefix either.
    const status = await executeOne(ctx, {
      signal,
      callId: ToolCallId('integration-status'),
      name: 'tool_search',
      arguments: { action: 'status' },
      agent,
    })
    expect(status.isError).toBe(false)

    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'continue again' }],
      source: { kind: 'user' },
    }))
    await agent.whenIdle()

    expect(requests).toHaveLength(3)
    expect(JSON.stringify(requests[2]?.tools)).toBe(JSON.stringify(requests[0]?.tools))
    expect(systemOf(requests[2])).toBe(systemOf(requests[0]))
  })

  it('applies a volatile surface change on the next request without a reload', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeExecutor)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjection)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(LlmRuntime)
    for (const name of ['browser_open', 'browser_click', 'db_query', 'skill', 'ask_user_question']) {
      ctx.tools.register(fixtureTool(name))
    }
    let live: object | undefined
    await ctx.plugin({
      ...ProgressiveTools,
      apply(inner: Context, config: never) {
        live = Reflect.get(config as object, 'alwaysVisible') as object
        return ProgressiveTools.apply(inner, config)
      },
    }, {
      groups: [
        { id: 'browser', include: ['browser_*'], description: 'Browser tools' },
        { id: 'database', include: ['db_*'], description: 'Database tools' },
      ],
    })
    await ctx.plugin(AgentLoop, { agents: [] })

    const requests: GenerateOptions[] = []
    ctx.on('llm/stream', (options) => {
      requests.push(options)
      return oneStopResponse()
    })

    const agent = await ctx.agentLoop.create(SessionId('request-volatile'), {
      provider: 'fixture',
      model: 'fixture',
    })
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'hello' }],
      source: { kind: 'user' },
    }))
    await agent.whenIdle()

    expect(requests).toHaveLength(1)
    expect(requests[0]?.tools?.map(tool => tool.name).sort()).toEqual([
      'ask_user_question',
      'skill',
      'tool_dispatch',
      'tool_search',
    ])

    if (live === undefined) throw new Error('volatile config reference missing')
    writeVolatile(live, ['ask_user_question'])

    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'continue' }],
      source: { kind: 'user' },
    }))
    await agent.whenIdle()

    expect(requests).toHaveLength(2)
    expect(requests[1]?.tools?.map(tool => tool.name).sort()).toEqual([
      'ask_user_question',
      'tool_dispatch',
      'tool_search',
    ])
  })

  it('keeps the deferred catalog after a registry change', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeExecutor)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjection)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(LlmRuntime)
    for (const name of ['browser_open', 'browser_click', 'db_query', 'skill', 'ask_user_question']) {
      ctx.tools.register(fixtureTool(name))
    }
    await ctx.plugin(ProgressiveTools, {
      groups: [
        { id: 'browser', include: ['browser_*'], description: 'Browser tools' },
        { id: 'database', include: ['db_*'], description: 'Database tools' },
      ],
    })
    await ctx.plugin(AgentLoop, { agents: [] })
    const requests: GenerateOptions[] = []
    ctx.on('llm/stream', (options) => {
      requests.push(options)
      return oneStopResponse()
    })

    const agent = await ctx.agentLoop.create(SessionId('catalog-refresh'), {
      provider: 'fixture',
      model: 'fixture',
    })
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'open a browser page' }],
      source: { kind: 'user' },
    }))
    await agent.whenIdle()

    const first = await executeOne(ctx, {
      signal,
      callId: ToolCallId('refresh-search-1'),
      name: 'tool_search',
      arguments: { query: 'browser navigation' },
      agent,
    })
    expect(first.isError).toBe(false)
    expect(searchMatches(first)).toContain('browser_open')

    // Any registry change after the first assembly must not collapse the
    // catalog: the rebuild has to read the unrestricted view.
    ctx.tools.register(fixtureTool('late_tool'))
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'continue' }],
      source: { kind: 'user' },
    }))
    await agent.whenIdle()

    const second = await executeOne(ctx, {
      signal,
      callId: ToolCallId('refresh-search-2'),
      name: 'tool_search',
      arguments: { query: 'late tool' },
      agent,
    })
    expect(second.isError).toBe(false)
    expect(searchMatches(second)).toContain('late_tool')
    // A late registration belongs to the catalog, never to the frozen surface.
    expect(requests).toHaveLength(2)
    expect(JSON.stringify(requests[1]?.tools)).toBe(JSON.stringify(requests[0]?.tools))

    const third = await executeOne(ctx, {
      signal,
      callId: ToolCallId('refresh-search-3'),
      name: 'tool_search',
      arguments: { query: 'browser navigation' },
      agent,
    })
    expect(searchMatches(third)).toContain('browser_open')
  })

  it('dispatches a deferred tool registered in an ancestor scope', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeExecutor)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjection)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(LlmRuntime)
    ctx.tools.register(fixtureTool('browser_open'))
    await ctx.plugin(ProgressiveTools, {
      groups: [{ id: 'browser', include: ['browser_*'], description: 'Browser tools' }],
    })
    await ctx.plugin(AgentLoop, { agents: [] })
    ctx.on('llm/stream', () => oneStopResponse())

    const presetKey = {}
    await ctx.plugin(Object.assign((inner: Context) => {
      const preset = createScope(inner, presetKey)
      preset.ctx.tools.register(fixtureTool('preset_tool'))
    }, { inject: ['tools'] }))

    const agent = await ctx.agentLoop.create(SessionId('ancestor-dispatch'), {
      provider: 'fixture',
      model: 'fixture',
    })
    bindScopeParent(agent, presetKey)
    // A registry change after the join forces the catalog to observe the
    // ancestor scope, matching an agent preset mounted before the agent.
    ctx.tools.register(fixtureTool('late_tool'))

    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'hello' }],
      source: { kind: 'user' },
    }))
    await agent.whenIdle()

    const globalSearch = await executeOne(ctx, {
      signal,
      callId: ToolCallId('ancestor-global-search'),
      name: 'tool_search',
      arguments: { query: 'browser navigation' },
      agent,
    })
    expect(searchMatches(globalSearch)).toContain('browser_open')
    const globalDispatch = await executeOne(ctx, {
      signal,
      callId: ToolCallId('ancestor-global-dispatch'),
      name: 'tool_dispatch',
      arguments: { tool: 'browser_open', arguments: {} },
      agent,
    })
    expect(globalDispatch.isError).toBe(false)
    expect(JSON.stringify(globalDispatch)).toContain('ran:browser_open')

    const search = await executeOne(ctx, {
      signal,
      callId: ToolCallId('ancestor-search'),
      name: 'tool_search',
      arguments: { query: 'preset tool' },
      agent,
    })
    expect(search.isError).toBe(false)
    expect(searchMatches(search)).toContain('preset_tool')

    const dispatch = await executeOne(ctx, {
      signal,
      callId: ToolCallId('ancestor-dispatch'),
      name: 'tool_dispatch',
      arguments: { tool: 'preset_tool', arguments: {} },
      agent,
    })
    expect(dispatch.isError).toBe(false)
    expect(JSON.stringify(dispatch)).toContain('ran:preset_tool')
  })
})

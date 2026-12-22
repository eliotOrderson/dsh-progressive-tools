import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { emitAgentEvent } from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { createScope } from '@deepseek-ai/dsh-scope'
import type { Scope } from '@deepseek-ai/dsh-scope'
import { SessionId } from '@deepseek-ai/dsh-session'
import * as ToolWeb from '@deepseek-ai/dsh-tool-web'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { createTestSession } from './support/session.js'
import { mountCore } from './support/runtime.js'
import { executeOne } from './support/execute-one.js'
import * as ProgressiveTools from '../src/index.js'

const signal = new AbortController().signal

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

async function waitFor(check: () => boolean, timeout = 1000): Promise<void> {
  const deadline = Date.now() + timeout
  while (!check()) {
    if (Date.now() > deadline) throw new Error('timed out waiting for condition')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

describe('tool-web integration', () => {
  it('exposes a provider-gated preset tool after its readiness changes post-freeze', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    ctx.tools.register(tool('browser_open'))

    let searchReady = false
    let searched = false
    const searchReadyCalls: (string | undefined)[] = []
    const web = {
      searchReady: (provider?: string) => {
        searchReadyCalls.push(provider)
        return searchReady
      },
      fetchReady: () => false,
      search: async () => {
        searched = true
        return { sources: [], truncated: false }
      },
      fetch: async () => {
        throw new Error('web_fetch is disabled in this fixture')
      },
    }
    const provide = ctx as unknown as { provide(name: string, value: unknown): void }
    provide.provide('web', web)

    const agents: Agent[] = []
    provide.provide('agents', {
      list: () => agents,
      get: (id: string) => agents.find(agent => agent.id === id),
    })

    await ctx.plugin(ProgressiveTools, { alwaysVisible: ['web_search'] })

    const presetKey = {}
    await ctx.plugin(Object.assign(async (inner: Context) => {
      const preset: Scope = createScope(inner, presetKey)
      await preset.ctx.plugin(ToolWeb, { fetch: false })
    }, { inject: ['tools', 'web', 'systemPrompt', 'agents'] }))

    const session = createTestSession(SessionId('tool-web-agent'))
    Object.defineProperty(session, 'requestContext', { value: () => undefined })
    const agent = {} as Agent
    let scope!: Scope
    await ctx.plugin(Object.assign((inner: Context) => {
      scope = createScope(inner, agent, { parent: presetKey })
    }, { inject: ['tools', 'systemPrompt'] }))
    Object.assign(agent, {
      id: session.id,
      session,
      ctx: scope.ctx,
      model: { current: () => ({ provider: 'fixture' }) },
    })
    agents.push(agent)

    emitAgentEvent(ctx, agent, 'agent/created', { source: 'startup' })
    await waitFor(() => !agent.ctx.tools.getAll(agent).some(entry => entry.name === 'browser_open'))
    expect(agent.ctx.tools.getAll(agent).map(entry => entry.name)).not.toContain('web_search')

    searchReady = true
    ;(ctx as unknown as { emit(name: string): void }).emit('web/providers-changed')
    await waitFor(() => agent.ctx.tools.getAll(agent).some(entry => entry.name === 'web_search'))

    const assembled = await ctx.systemPrompt.assemble({ scope: agent, agent, signal })
    expect(assembled.tools.map(schema => schema.name)).toContain('web_search')
    expect(searchReadyCalls).toContain('fixture')

    const result = await executeOne(ctx, {
      signal,
      callId: ToolCallId('tool-web-search'),
      name: 'web_search',
      arguments: { queries: ['fixture query'] },
      agent,
    })
    expect(result.isError).toBe(false)
    expect(searched).toBe(true)
  })
})

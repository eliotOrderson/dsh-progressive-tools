import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { bindScopeParent, createScope } from '@deepseek-ai/dsh-scope'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'
import * as ProgressiveTools from '../src/index.js'
import { resolveConfig } from '../src/index.js'
import { catalogSnapshot, ProgressiveToolsCatalog } from '../src/host/remote.js'

function schema(name: string, description = `${name} fixture`) {
  return { name, description, parameters: {} }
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

describe('catalogSnapshot', () => {
  it('separates fixed plugin tools and drops the program transport', () => {
    const config = resolveConfig({ alwaysVisible: ['read'] })
    const snapshot = catalogSnapshot(
      [schema('tool_dispatch'), schema('run_code'), schema('bash'), schema('tool_search'), schema('read')],
      config,
    )
    expect(snapshot.patterns).toEqual(['read'])
    expect(snapshot.autoload).toBe(false)
    expect(snapshot.tools.map(entry => entry.name)).toEqual(['bash', 'read', 'tool_dispatch', 'tool_search'])
    expect(snapshot.tools.filter(entry => entry.fixed).map(entry => entry.name)).toEqual(['tool_dispatch', 'tool_search'])
    expect(snapshot.tools.filter(entry => entry.enabled).map(entry => entry.name)).toEqual(['read', 'tool_dispatch', 'tool_search'])
  })

  it('reports autoload as the source of the remaining surface', () => {
    const schemas = [schema('tool_search'), schema('tool_dispatch'), schema('read'), schema('bash')]
    const config = resolveConfig({ alwaysVisible: ['read'], autoloadMaxTools: 3 })
    const snapshot = catalogSnapshot(schemas, config)
    expect(snapshot.autoload).toBe(true)
    expect(snapshot.tools.every(entry => entry.enabled)).toBe(true)
  })

  it('marks the result reader fixed only while the result budget is on', () => {
    const schemas = [schema('tool_result_read'), schema('read')]
    const fixed = (resultBudget: boolean) => catalogSnapshot(schemas, resolveConfig({ resultBudget }))
      .tools.find(entry => entry.name === 'tool_result_read')?.fixed
    expect(fixed(true)).toBe(true)
    expect(fixed(false)).toBe(false)
  })
})

describe('catalog Remote', () => {
  it('exposes the live registry through the provided namespace', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    for (const name of ['read', 'bash', 'mystery']) ctx.tools.register(tool(name))
    const config = resolveConfig({ alwaysVisible: ['read', 'bash'] })
    const plugin = ctx.plugin(ProgressiveTools, { alwaysVisible: ['read', 'bash'] })
    await plugin

    const remote = (ctx as unknown as { get(name: string): unknown }).get('progressiveTools')
    expect(remote).toBeInstanceOf(ProgressiveToolsCatalog)
    expect(Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(remote as object),
      '@deepseek-ai/dsh-typert-protocol/remote-methods',
    )?.value).toEqual({
      version: 1,
      methods: [
        { method: 'catalog', invocation: { kind: 'direct' } },
        { method: 'setVisible', invocation: { kind: 'direct' } },
      ],
    })
    expect(Reflect.get(remote as object, 'typertRemote')).toMatchObject({
      serviceKey: 'progressiveTools',
      namespace: 'progressiveTools',
    })
    const snapshot = (remote as ProgressiveToolsCatalog).catalog()
    expect(snapshot.patterns).toEqual(config.alwaysVisible)
    expect(snapshot.tools.map(entry => entry.name)).toEqual([
      'bash',
      'mystery',
      'read',
      'tool_dispatch',
      'tool_search',
    ])
    await plugin.dispose()
  })

  it('includes preset tools hidden from the agent scope by the stable restriction', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    ctx.tools.register(tool('read'))
    const presetKey = {}
    await ctx.plugin(Object.assign((inner: Context) => {
      const preset = createScope(inner, presetKey)
      preset.ctx.tools.register(tool('bash'))
    }, { inject: ['tools'] }))
    const agentKey = {}
    bindScopeParent(agentKey, presetKey)
    await ctx.plugin(Object.assign((inner: Context) => {
      const scope = createScope(inner, agentKey)
      scope.ctx.tools.register(tool('own_tool'))
      scope.ctx.tools.restrict({ allow: ['read'] })
    }, { inject: ['tools'] }))
    ctx.provide('agents', { list: () => [agentKey] })
    const plugin = ctx.plugin(ProgressiveTools, { alwaysVisible: ['read'] })
    await plugin

    const remote = (ctx as unknown as { get(name: string): unknown }).get('progressiveTools') as ProgressiveToolsCatalog
    const names = remote.catalog().tools.map(entry => entry.name)
    expect(names).toContain('bash')
    expect(names).toContain('own_tool')
    await plugin.dispose()
  })

  it('marks agent-scope tools enabled because no restriction can hide them', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    const agent = {} as Agent
    await ctx.plugin(Object.assign((inner: Context) => {
      const scope = createScope(inner, agent)
      Object.assign(agent, { id: 'agent-scope', session: undefined, ctx: scope.ctx })
      scope.ctx.tools.register(tool('own_tool'))
    }, { inject: ['tools'] }))
    ctx.provide('agents', { list: () => [agent] })
    const plugin = ctx.plugin(ProgressiveTools, { alwaysVisible: ['read'] })
    await plugin

    const remote = (ctx as unknown as { get(name: string): unknown }).get('progressiveTools') as ProgressiveToolsCatalog
    const own = remote.catalog().tools.find(entry => entry.name === 'own_tool')
    expect(own?.enabled).toBe(true)
    expect(own?.fixed).toBe(true)
    await plugin.dispose()
  })

  it('reports a missing config editor instead of claiming a save', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    const plugin = ctx.plugin(ProgressiveTools, {})
    await plugin
    const remote = (ctx as unknown as { get(name: string): unknown }).get('progressiveTools') as ProgressiveToolsCatalog
    await expect(remote.setVisible(['read'])).rejects.toThrow('Configuration cannot be saved')
    await plugin.dispose()
  })

  it('writes the selected list through the config editor and reports it', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    let written: unknown
    ctx.provide('configEditor', {
      edit: async (_entry: unknown, change: (current: Record<string, unknown>) => Record<string, unknown>) => {
        written = change({ mode: 'stable-proxy', alwaysVisible: ['read'] })
      },
    })
    const remote = new ProgressiveToolsCatalog(
      ctx,
      () => resolveConfig({}),
      { id: 'dsh-progressive-tools' },
      undefined,
    )
    await expect(remote.setVisible(['read', 'bash'])).resolves.toEqual({
      saved: true,
      patterns: ['read', 'bash'],
    })
    expect(written).toEqual({ mode: 'stable-proxy', alwaysVisible: ['read', 'bash'] })
  })

  it('re-reads the config provider so a live save is visible immediately', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, {})
    await ctx.plugin(ToolRuntime)
    ctx.tools.register(tool('read'))
    ctx.tools.register(tool('bash'))
    let current = resolveConfig({ alwaysVisible: ['read'] })
    const remote = new ProgressiveToolsCatalog(ctx, () => current, undefined)
    const enabledOf = (name: string): boolean | undefined =>
      remote.catalog().tools.find(entry => entry.name === name)?.enabled
    expect(enabledOf('bash')).toBe(false)
    current = resolveConfig({ alwaysVisible: ['read', 'bash'] })
    expect(enabledOf('bash')).toBe(true)
    expect(remote.catalog().patterns).toEqual(['read', 'bash'])
    await Promise.resolve()
  })
})

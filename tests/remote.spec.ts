import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { mountCore } from './support/runtime.js'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { bindScopeParent, createScope } from '@deepseek-ai/dsh-scope'
import { defineTool } from '@deepseek-ai/dsh-tools'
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
    const config = resolveConfig({ mode: ['stable-proxy'], alwaysVisible: ['read'] })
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

  it('ships the JSON-safe search index the page ranks with', () => {
    const snapshot = catalogSnapshot(
      [schema('read'), schema('bash'), schema('run_code')],
      resolveConfig({ alwaysVisible: ['read'], disabledTools: ['bash'] }),
    )
    expect(snapshot.search.tools.map(tool => tool.name).sort()).toEqual(['bash', 'read'])
    expect(snapshot.search.tools.every(tool => tool.searchText.length > 0)).toBe(true)
    expect(snapshot.search.groups.length).toBeGreaterThan(0)
    expect(snapshot.search.totalEstimatedTokens).toBeGreaterThan(0)
    expect(JSON.parse(JSON.stringify(snapshot.search))).toEqual(snapshot.search)
  })

  it('attaches shared group metadata to every tool', () => {
    const snapshot = catalogSnapshot(
      [
        schema('read'),
        schema('bash'),
        schema('tool_search'),
        schema('ide_lsp'),
        schema('acme_deploy'),
        schema('mystery'),
      ],
      resolveConfig({ alwaysVisible: ['read'] }),
    )
    expect(snapshot.groups.map(group => group.id)).toEqual([
      'builtin:files',
      'builtin:terminal',
      'builtin:tools',
      'plugin:acme',
      'plugin:ide',
      'plugin:other',
    ])
    expect(snapshot.tools.find(entry => entry.name === 'read')?.group).toBe('builtin:files')
    expect(snapshot.tools.find(entry => entry.name === 'ide_lsp')?.group).toBe('plugin:ide')
    const known = new Set(snapshot.groups.map(group => group.id))
    expect(snapshot.tools.every(entry => known.has(entry.group))).toBe(true)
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

  it('treats the dispatcher as fixed in both modes', () => {
    const schemas = [schema('tool_search'), schema('tool_dispatch'), schema('tool_result_read'), schema('read')]
    const stable = catalogSnapshot(schemas, resolveConfig({ mode: ['stable-proxy'], resultBudget: true }))
    const stableEntry = (name: string) => stable.tools.find(tool => tool.name === name)
    expect(stableEntry('tool_search')).toMatchObject({ fixed: true, fixedReason: 'plugin' })
    expect(stableEntry('tool_dispatch')).toMatchObject({ fixed: true, fixedReason: 'plugin' })
    expect(stableEntry('tool_result_read')).toMatchObject({ fixed: true, fixedReason: 'plugin' })

    const direct = catalogSnapshot(schemas, resolveConfig({ mode: ['native-call'], resultBudget: true }))
    const directEntry = (name: string) => direct.tools.find(tool => tool.name === name)
    expect(directEntry('tool_search')).toMatchObject({ fixed: true, fixedReason: 'plugin' })
    expect(directEntry('tool_dispatch')).toMatchObject({ fixed: true, fixedReason: 'plugin' })
    expect(directEntry('tool_result_read')).toMatchObject({ fixed: true, fixedReason: 'plugin' })
  })
})

describe('catalog Remote', () => {
  it('exposes the live registry through the provided namespace', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    for (const name of ['read', 'bash', 'mystery']) ctx.tools.register(tool(name))
    const config = resolveConfig({ mode: ['stable-proxy'], alwaysVisible: ['read', 'bash'] })
    const plugin = ctx.plugin(ProgressiveTools, {
      mode: ['stable-proxy'],
      alwaysVisible: ['read', 'bash'],
    })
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
        { method: 'setTools', invocation: { kind: 'direct' } },
        { method: 'sessionCatalog', invocation: { kind: 'direct' } },
        { method: 'setSessionTool', invocation: { kind: 'direct' } },
        { method: 'clearSessionTools', invocation: { kind: 'direct' } },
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
    await mountCore(ctx)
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
    const plugin = ctx.plugin(ProgressiveTools, { mode: ['stable-proxy'], alwaysVisible: ['read'] })
    await plugin

    const remote = (ctx as unknown as { get(name: string): unknown }).get('progressiveTools') as ProgressiveToolsCatalog
    const names = remote.catalog().tools.map(entry => entry.name)
    expect(names).toContain('bash')
    expect(names).toContain('own_tool')
    await plugin.dispose()
  })

  it('marks agent-scope tools enabled because no restriction can hide them', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    const agent = {} as Agent
    await ctx.plugin(Object.assign((inner: Context) => {
      const scope = createScope(inner, agent)
      Object.assign(agent, { id: 'agent-scope', session: undefined, ctx: scope.ctx })
      scope.ctx.tools.register(tool('own_tool'))
    }, { inject: ['tools'] }))
    ctx.provide('agents', { list: () => [agent] })
    const plugin = ctx.plugin(ProgressiveTools, { mode: ['stable-proxy'], alwaysVisible: ['read'] })
    await plugin

    const remote = (ctx as unknown as { get(name: string): unknown }).get('progressiveTools') as ProgressiveToolsCatalog
    const own = remote.catalog().tools.find(entry => entry.name === 'own_tool')
    expect(own?.enabled).toBe(true)
    expect(own?.fixed).toBe(true)
    expect(own?.fixedReason).toBe('agent-scope')
    expect(own?.disabled).toBe(false)
    await plugin.dispose()
  })

  it('reports disabled names without letting them touch fixed tools', () => {
    const config = resolveConfig({ alwaysVisible: ['read'], disabledTools: ['bash', 'tool_search'] })
    const snapshot = catalogSnapshot(
      [schema('tool_dispatch'), schema('tool_search'), schema('read'), schema('bash')],
      config,
    )
    expect(snapshot.disabled).toEqual(['bash'])
    const bash = snapshot.tools.find(entry => entry.name === 'bash')
    expect(bash).toMatchObject({ enabled: false, disabled: true, fixed: false, fixedReason: null })
    const search = snapshot.tools.find(entry => entry.name === 'tool_search')
    expect(search).toMatchObject({ enabled: true, disabled: false, fixed: true, fixedReason: 'plugin' })
    const read = snapshot.tools.find(entry => entry.name === 'read')
    expect(read).toMatchObject({ enabled: true, disabled: false, fixedReason: null })
  })

  it('keeps autoload from promoting a disabled tool', () => {
    const config = resolveConfig({ alwaysVisible: ['read'], autoloadMaxTools: 5, disabledTools: ['bash'] })
    const snapshot = catalogSnapshot(
      [schema('tool_search'), schema('tool_dispatch'), schema('read'), schema('bash'), schema('mystery')],
      config,
    )
    expect(snapshot.autoload).toBe(true)
    expect(snapshot.tools.find(entry => entry.name === 'bash')).toMatchObject({
      enabled: false,
      disabled: true,
    })
    expect(snapshot.tools.find(entry => entry.name === 'mystery')?.enabled).toBe(true)
  })

  it('reports a missing config editor instead of claiming a save', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    const plugin = ctx.plugin(ProgressiveTools, {})
    await plugin
    const remote = (ctx as unknown as { get(name: string): unknown }).get('progressiveTools') as ProgressiveToolsCatalog
    await expect(remote.setVisible(['read'])).rejects.toThrow('Configuration cannot be saved')
    await expect(remote.setTools(['read'], ['bash'])).rejects.toThrow('Configuration cannot be saved')
    await plugin.dispose()
  })

  it('writes the selected list through the config editor and reports it', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    let written: unknown
    ctx.provide('configEditor', {
      edit: async (_entry: unknown, change: (current: Record<string, unknown>) => Record<string, unknown>) => {
        written = change({ mode: ['stable-proxy'], alwaysVisible: ['read'] })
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
    expect(written).toEqual({ mode: ['stable-proxy'], alwaysVisible: ['read', 'bash'] })
  })

  it('writes both surface lists and filters fixed and agent-scope names', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    const agent = {} as Agent
    ctx.provide('agents', { list: () => [agent] })
    let written: unknown
    ctx.provide('configEditor', {
      edit: async (_entry: unknown, change: (current: Record<string, unknown>) => Record<string, unknown>) => {
        written = change({ mode: ['stable-proxy'], alwaysVisible: ['read'], disabledTools: ['bash'] })
      },
    })
    const remote = new ProgressiveToolsCatalog(
      ctx,
      () => resolveConfig({}),
      { id: 'dsh-progressive-tools' },
      () => new Set(['own_tool']),
    )
    await expect(remote.setTools(
      ['read', 'bash'],
      ['bash', 'own_tool', 'tool_search', 'run_code'],
    )).resolves.toEqual({
      saved: true,
      patterns: ['read'],
      disabled: ['bash'],
    })
    expect(written).toEqual({
      mode: ['stable-proxy'],
      alwaysVisible: ['read'],
      disabledTools: ['bash'],
    })
  })

  it('preserves ignored disabled entries so a save cannot re-enable them for another agent', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    const agent = {} as Agent
    ctx.provide('agents', { list: () => [agent] })
    let written: unknown
    ctx.provide('configEditor', {
      edit: async (_entry: unknown, change: (current: Record<string, unknown>) => Record<string, unknown>) => {
        written = change({
          mode: ['stable-proxy'],
          alwaysVisible: ['read'],
          disabledTools: ['bash', 'own_tool', 'tool_search', 'run_code'],
        })
      },
    })
    const remote = new ProgressiveToolsCatalog(
      ctx,
      () => resolveConfig({ disabledTools: ['bash', 'own_tool', 'tool_search', 'run_code'] }),
      { id: 'dsh-progressive-tools' },
      () => new Set(['own_tool']),
    )
    await expect(remote.setTools(['read'], ['bash'])).resolves.toEqual({
      saved: true,
      patterns: ['read'],
      disabled: ['bash'],
    })
    expect(written).toEqual({
      mode: ['stable-proxy'],
      alwaysVisible: ['read'],
      disabledTools: ['bash', 'own_tool', 'tool_search', 'run_code'],
    })
  })

  it('rejects wildcard disabled names instead of silently writing an inert entry', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    let edited = false
    ctx.provide('configEditor', {
      edit: async () => { edited = true },
    })
    const remote = new ProgressiveToolsCatalog(
      ctx,
      () => resolveConfig({}),
      { id: 'dsh-progressive-tools' },
    )
    await expect(remote.setTools(['read'], ['browser_*'])).rejects.toThrow(/exact tool names/)
    expect(edited).toBe(false)
  })

  it('re-reads the config provider so a live save is visible immediately', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    ctx.tools.register(tool('read'))
    ctx.tools.register(tool('bash'))
    let current = resolveConfig({ alwaysVisible: ['read'], disabledTools: ['bash'] })
    const remote = new ProgressiveToolsCatalog(ctx, () => current, undefined)
    const enabledOf = (name: string): boolean | undefined =>
      remote.catalog().tools.find(entry => entry.name === name)?.enabled
    expect(enabledOf('bash')).toBe(false)
    expect(remote.catalog().disabled).toEqual(['bash'])
    current = resolveConfig({ alwaysVisible: ['read', 'bash'] })
    expect(enabledOf('bash')).toBe(true)
    expect(remote.catalog().patterns).toEqual(['read', 'bash'])
    expect(remote.catalog().disabled).toEqual([])
    await Promise.resolve()
  })
})

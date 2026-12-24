import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { emitAgentEvent } from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import PtcRuntime from '@deepseek-ai/dsh-ptc-runtime'
import type { PtcRunRequest, PtcRunResult, PtcRunSpec } from '@deepseek-ai/dsh-ptc-runtime'
import { createScope } from '@deepseek-ai/dsh-scope'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createTestSession } from './support/session.js'
import { mountCore } from './support/runtime.js'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import { PtcToolRegistry } from '@deepseek-ai/dsh-tool-registry-ptc'
import * as ProgressiveTools from '../src/index.js'

// Exercise the real PTC root without launching an interpreter.
class BindingRuntime extends PtcRuntime {
  readonly isolation = 'fixture'
  readonly language = 'typescript'

  resolve(request: PtcRunRequest): PtcRunSpec {
    return { ...request, cwd: request.cwd ?? process.cwd(), timeoutMs: request.timeoutMs ?? null }
  }

  run(spec: PtcRunSpec): Promise<PtcRunResult> {
    void spec
    return Promise.resolve({ output: [] })
  }
}

class ScopedReplRuntime extends BindingRuntime {
  override get programFormat() {
    return 'scoped-repl' as const
  }
}

describe('PTC root registry', () => {
  it('leaves the root surface and generated SDK unchanged', async () => {
    const ctx = new Context()
    await mountCore(ctx, { root: 'none' })
    await ctx.plugin(BindingRuntime)
    ctx.tools.register(defineTool({
      name: 'browser_open',
      description: 'Open a browser page',
      parameters: { url: { type: 'string', required: true } },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async args => `opened:${args.url}`,
    }))
    const plugin = await ctx.plugin(ProgressiveTools, {
      mode: ['stable-proxy'],
      groups: [{ id: 'browser', include: ['browser_*'], description: 'Browser tools' }],
    })
    const session = createTestSession(SessionId('ptc-root-guard'))
    const agent = { id: session.id, session } as unknown as Agent
    await ctx.plugin(Object.assign((inner: Context) => {
      Object.assign(agent, { ctx: createScope(inner, agent).ctx })
    }, { inject: ['tools', 'systemPrompt'] }))

    const registry = new PtcToolRegistry(ctx, { name: 'run_code' })
    const disposeRoot = registry.mountRoot()
    const toolStep = ToolStep.capture(ctx.tools, agent)
    const assembled = await ctx.systemPrompt.assemble({ agent, scope: agent, toolStep })
    const sdk = assembled.sections.find(section => section.name === 'tools:sdk')?.text ?? ''

    expect(assembled.tools.map(tool => tool.name)).toEqual(['run_code'])
    expect(sdk).toContain('browser_open')
    expect(sdk).toContain('tool_search')
    expect(sdk).toContain('tool_dispatch')
    expect(assembled.sections.some(section => section.name === 'dsh-progressive-tools:capabilities')).toBe(false)
    expect(assembled.sections.some(section => section.name === 'dsh-progressive-tools:discovery')).toBe(false)

    disposeRoot()
    await plugin.dispose()
  })
})

describe('PTC SDK rendering', () => {
  it('regenerates tools:sdk with the runtime program format', async () => {
    const ctx = new Context()
    await mountCore(ctx)
    await ctx.plugin(ScopedReplRuntime)
    ctx.tools.register(defineTool({
      name: 'browser_open',
      description: 'Open a browser page',
      parameters: { url: { type: 'string', required: true } },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async args => `opened:${args.url}`,
    }))
    const plugin = await ctx.plugin(ProgressiveTools, {
      mode: ['stable-proxy'],
      groups: [{ id: 'browser', include: ['browser_*'], description: 'Browser tools' }],
    })
    const session = createTestSession(SessionId('sdk-format'))
    const agent = {} as Agent
    await ctx.plugin(Object.assign((inner: Context) => {
      Object.assign(agent, { id: session.id, session, ctx: createScope(inner, agent).ctx })
    }, { inject: ['tools', 'systemPrompt'] }))
    ctx.systemPrompt.section({ name: 'tools:sdk', order: 1000, text: 'stale' })
    emitAgentEvent(ctx, agent, 'agent/created', { source: 'startup' })
    const toolStep = ToolStep.capture(ctx.tools, agent)
    const assembled = await ctx.systemPrompt.assemble({ agent, scope: agent, toolStep })
    const sdk = assembled.sections.find(section => section.name === 'tools:sdk')?.text ?? ''

    expect(sdk).toContain('declare const tools')
    expect(sdk).toContain('the program to execute')
    expect(sdk).not.toContain('the body of an async TypeScript function')

    await plugin.dispose()
  })
})

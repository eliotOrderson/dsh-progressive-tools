import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { assembleContextFor, emitAgentEvent } from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { createScope } from '@deepseek-ai/dsh-scope'
import { Session, SessionId } from '@deepseek-ai/dsh-session'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'
import { buildBaselineReport, markSize } from '../src/eval/baseline.js'
import * as ProgressiveTools from '../src/index.js'
import { executeOne } from './support/execute-one.js'
import * as NativeExecutor from '@deepseek-ai/dsh-tool-executor-native'

const signal = new AbortController().signal
const body = 'payload '.repeat(1_500)

async function measure(legacyResults: boolean): Promise<{ value: string; content: string }> {
  const ctx = new Context()
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeExecutor)
  ctx.tools.register(defineTool({
    name: 'browser_open',
    description: 'Open a page',
    parameters: { url: { type: 'string', required: true } },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    execute: async () => body,
  }))
  await ctx.plugin(ProgressiveTools, {
    legacyResults,
    groups: [{ id: 'browser', include: ['browser_*'], description: 'Browser tools' }],
  })
  const session = Session.create(SessionId(`baseline-${legacyResults ? 'legacy' : 'current'}`))
  const agent = {} as Agent
  await ctx.plugin(Object.assign((inner: Context) => {
    Object.assign(agent, { id: session.id, session, ctx: createScope(inner, agent).ctx })
  }, { inject: ['tools', 'systemPrompt'] }))
  emitAgentEvent(ctx, agent, 'agent/created', { source: 'startup' })
  await ctx.systemPrompt.assemble({ scope: agent, agent, signal })
  await executeOne(ctx, {
    signal,
    callId: ToolCallId('search'),
    name: 'tool_search',
    arguments: { query: 'browser_open' },
    agent,
  })
  const dispatched = await executeOne(ctx, {
    signal,
    callId: ToolCallId('dispatch'),
    name: 'tool_dispatch',
    arguments: { tool: 'browser_open', arguments: { url: 'https://example.test' } },
    agent,
  })
  if (dispatched.isError) throw new Error(dispatched.error.message)
  const content = dispatched.content.map(block => block.type === 'text' ? block.text : '').join('')
  return { value: JSON.stringify(dispatched.value), content }
}

function codeModeText(programReturn: string): string {
  return JSON.stringify({ logs: [], result: JSON.parse(programReturn) as unknown })
}

describe('deterministic volume baseline', () => {
  it('builds the character report and keeps the current program return smaller', async () => {
    const current = await measure(false)
    const legacy = await measure(true)
    const direct = markSize(body, 4)
    const currentProgram = markSize(codeModeText(current.value), 4)
    const legacyProgram = markSize(codeModeText(legacy.value), 4)
    expect(current.content).toBe(body)
    expect(currentProgram.characters).toBeLessThan(legacyProgram.characters)
    const report = buildBaselineReport({
      pluginVersion: '0.8.0',
      hostVersion: '0.2.2-rc.5',
      config: { mode: 'stable-proxy', legacyResults: false, resultBudget: false },
      catalogToolCount: 1,
      omittedDefinitionTokens: 1,
      requestText: body,
      charactersPerToken: 4,
      traces: [
        { kind: 'execution', parent: 'run_code', dispatcher: 'tool_dispatch', targetTool: 'browser_open', characters: currentProgram.characters },
        { kind: 'result', targetTool: 'browser_open', characters: direct.characters, note: 'direct model content' },
      ],
    })
    expect(report.requests[0]?.cost.reason).toBe('unknown')
    expect(report.executions).toHaveLength(2)
    expect(report.pluginVersion).toBe('0.8.0')
  })
})

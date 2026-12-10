import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolExecutionResult } from '@deepseek-ai/dsh-tools'

export interface SingleCall {
  readonly signal: AbortSignal
  readonly callId: ToolCallId
  readonly name: string
  readonly arguments: unknown
  readonly agent?: Agent
}

/**
 * Run one tool call through the batch executor and return its settled result.
 * 0.2.2-rc.3 replaced the single-call `tools.execute(input)` shape with a batch
 * of raw model calls, so tests keep the single-call spelling they assert on.
 * @param ctx - composition root owning the tool runtime.
 * @param call - one named call with parsed arguments.
 * @returns the settled execution result for that call.
 */
export async function executeOne(ctx: Context, call: SingleCall): Promise<ToolExecutionResult> {
  const batch = await ctx.tools.execute({
    calls: [{
      type: 'tool-call',
      id: call.callId,
      name: call.name,
      arguments: JSON.stringify(call.arguments ?? {}),
    }],
    signal: call.signal,
    ...call.agent === undefined ? {} : { agent: call.agent },
  })
  const first = batch.results[0]
  if (first === undefined) throw new Error(`no settled result for ${call.name}`)
  return first.result
}

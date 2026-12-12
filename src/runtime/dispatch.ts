/**
 * Deferred dispatch: resolve the target through the registry, run it through
 * the ordered policy pipeline, and convert the outcome to a canonical value.
 */

import { HarnessError, ToolCallId } from '@deepseek-ai/dsh-llm'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { InferValue, ToolExecution, ToolExecutionResult, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { scopeChainOf } from '@deepseek-ai/dsh-scope'
import { isRecord } from '../protocol/events.js'
import { DISPATCH_PROTOCOL_V1, DISPATCH_PROTOCOL_V2 } from '../protocol/projection.js'
import { proxyResultSchema } from '../protocol/results.js'
import type { JsonValue } from '../config/schema.js'
import { budgetDispatchContent } from './result-budget.js'
import { prepareStableState } from './restriction.js'
import type { Runtime } from './install.js'

type ProxyResult = InferValue<typeof proxyResultSchema>

/** Registry fallback so a deferred tool stays resolvable off the stable surface. */
export function globalTool(runtime: Runtime, name: string) {
  return runtime.ctx.tools.definitions(undefined).find(definition => definition.name === name)
}

// A preset mounts most tool plugins in an ancestor scope of the agent, and the
// stable restriction hides deferred tools from the agent's own view, so a
// dispatch must also consult the agent's scope chain.
export function ancestorTool(runtime: Runtime, name: string, scope: object | undefined) {
  if (scope === undefined) return undefined
  for (const ancestor of scopeChainOf(scope).slice(1)) {
    const definition = runtime.ctx.tools.get(name, ancestor)
    if (definition !== undefined) return definition
  }
  return undefined
}

// The canonical envelope is {tool, arguments}. A call wrapped as
// {tool: <dispatcher>, arguments: {tool, arguments}} is unwrapped instead of
// dispatching the dispatcher itself; its inner envelope may still use the
// legacy `name` key, which the schema never validates.
function dispatchTarget(
  args: unknown,
  dispatchToolName: string,
): { tool: string; arguments: Record<string, unknown> } {
  const record = isRecord(args) ? args : {}
  let tool = typeof record.tool === 'string' ? record.tool : undefined
  let toolArguments = record.arguments
  if (tool === dispatchToolName && isRecord(toolArguments)) {
    const inner = toolArguments
    const innerTool = typeof inner.tool === 'string' ? inner.tool : typeof inner.name === 'string' ? inner.name : undefined
    if (innerTool !== undefined) {
      tool = innerTool
      toolArguments = inner.arguments
    }
  }
  if (tool === undefined) {
    throw new Error(`${dispatchToolName} needs "tool": the exact target name from discovery (at the top level, not inside "arguments")`)
  }
  if (toolArguments === undefined) return { tool, arguments: {} }
  if (!isRecord(toolArguments)) {
    throw new Error(`${dispatchToolName} needs "arguments": an object of parameters for ${JSON.stringify(tool)}`)
  }
  return { tool, arguments: toolArguments }
}

export function dispatchedName(runtime: Runtime, args: unknown): string {
  try {
    return dispatchTarget(args, runtime.config.dispatchToolName).tool
  } catch {
    return ''
  }
}

export async function executeDispatch(
  runtime: Runtime,
  args: unknown,
  exec: ToolRunContext,
): Promise<ProxyResult> {
  const config = runtime.config
  if (exec.agent === undefined) throw new Error(`${config.dispatchToolName} requires an agent-scoped execution`)
  const target = dispatchTarget(args, config.dispatchToolName)
  const state = prepareStableState(runtime, exec.agent)
  if (!state.progressive.catalog.tools.has(target.tool)) {
    if (state.stableNames?.has(target.tool)) {
      throw new Error(`tool ${JSON.stringify(target.tool)} is already visible and should be called directly`)
    }
    throw new Error(`tool ${JSON.stringify(target.tool)} is not in the deferred catalog`)
  }
  if (config.requireDiscovery
    && !state.discovered.has(target.tool)
    && !(config.statusGrantsDiscovery && state.catalogListed)) {
    throw new Error(`tool ${JSON.stringify(target.tool)} has not been discovered; call ${config.toolName} with the exact name ${JSON.stringify(target.tool)} as the query to load its schema, then dispatch`)
  }
  // The stable surface restricts deferred tools away from the agent view, so
  // resolve through the registry the whole composition shares.
  const definition = exec.agent.ctx.tools.get(target.tool, exec.agent)
    ?? ancestorTool(runtime, target.tool, exec.agent)
    ?? globalTool(runtime, target.tool)
  if (definition === undefined) throw new Error(`tool ${JSON.stringify(target.tool)} is no longer registered`)

  runtime.authorizedProxyParents.add(exec.token)
  try {
    const prepared = await runtime.pipeline.prepare({
      signal: exec.signal,
      callId: ToolCallId(`${String(exec.callId)}:dispatch`),
      rootCallId: exec.rootCallId,
      parent: exec.token,
      name: target.tool,
      arguments: target.arguments,
      agent: exec.agent,
      ...exec.toolSet === undefined ? {} : { toolSet: exec.toolSet },
    })
    const nested = prepared.kind === 'dispatch'
      ? await runtime.pipeline.complete(prepared.exec, await runtime.pipeline.dispatch(prepared.exec))
      : await runtime.pipeline.complete(prepared.exec, prepared)
    for (const context of nested.additionalContexts ?? []) exec.deferContext(context)
    if (nested.concludesTurn === true) exec.concludeTurn()
    if (nested.isError) {
      // A HarnessError keeps the real tool's routable failure identity
      // instead of collapsing it into an unstructured message.
      const failure = new HarnessError(
        `${target.tool}: ${nested.error.message}`,
        nested.error.info?.code ?? 'DISPATCH_TARGET_ERROR',
      )
      if (nested.error.info !== undefined) failure.name = nested.error.info.name
      throw failure
    }
    if (config.legacyResults) {
      return {
        protocol: DISPATCH_PROTOCOL_V1,
        tool: target.tool,
        value: nested.value,
        content: nested.content as unknown as JsonValue,
      } as ProxyResult
    }
    runtime.dispatchContent.set(exec.token, [...nested.content])
    return {
      protocol: DISPATCH_PROTOCOL_V2,
      tool: target.tool,
      value: nested.value,
    } as ProxyResult
  } finally {
    runtime.authorizedProxyParents.delete(exec.token)
  }
}

// Parallel scheduling follows the real tool's own classifier so deferred
// tools keep the concurrency they declare; unknown targets stay exclusive.
export function dispatchIsConcurrencySafe(runtime: Runtime, args: unknown): boolean {
  let target
  try {
    target = dispatchTarget(args, runtime.config.dispatchToolName)
  } catch {
    return false
  }
  const definition = runtime.ctx.tools.get(target.tool)
  if (definition?.isConcurrencySafe === undefined) return false
  try {
    return definition.isConcurrencySafe(target.arguments) === true
  } catch {
    return false
  }
}

export function finalizeDispatchContent(
  runtime: Runtime,
  exec: Readonly<ToolExecution>,
  result: Readonly<ToolExecutionResult>,
): ContentBlock[] | undefined {
  const config = runtime.config
  const stored = runtime.dispatchContent.get(exec.token)
  runtime.dispatchContent.delete(exec.token)
  if (result.isError || stored === undefined) return undefined
  // Nested calls keep the target rendering. The outer run_code result
  // carries the separate model-text budget, so the body is not compressed twice.
  if (!config.resultBudget || exec.parent !== undefined || exec.agent === undefined) return [...stored]
  let toolName = config.dispatchToolName
  try {
    toolName = dispatchTarget(exec.arguments, config.dispatchToolName).tool
  } catch {
    // Malformed arguments already failed before content finalization.
  }
  return budgetDispatchContent(String(exec.agent.id), toolName, stored, config.resultBudgetCharacters)
}

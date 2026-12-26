/**
 * Tool registrations for the stable surface. Registration happens once on
 * install; every callback reads the live runtime config.
 */

import { defineTool } from '@deepseek-ai/dsh-tools'
import { renderSearchText } from '../render/search-text.js'
import { proxyContent, proxyResultSchema } from '../protocol/results.js'
import { dispatchIsConcurrencySafe, dispatchedName, executeDispatch, finalizeDispatchContent } from './dispatch.js'
import { readStoredResult } from './result-budget.js'
import { executeSearch, searchPresentationMeta } from './search-result.js'
import { prepareStableState } from './restriction.js'
import { classifyToolTarget } from './target.js'
import type { Runtime } from './install.js'

export function registerTools(runtime: Runtime): void {
  registerStableTools(runtime)
}

function registerStableTools(runtime: Runtime): void {
  const ctx = runtime.ctx
  const config = runtime.config
  ctx.tools.register(defineTool({
    name: config.toolName,
    description: 'Load deferred tool definitions by exact name, or search by capability keywords when the name is unknown.',
    parameters: {
      query: {
        type: 'string',
        required: true,
        description: "A deferred tool's exact name when the list names it; otherwise task-oriented capability keywords from the request (any language). Include the object, action, or service involved. If nothing matches, retry once with a short English equivalent.",
      },
      tool_schema: {
        type: 'boolean',
        description: 'Include parameter descriptions and force a full definition even if the same definition is already in the conversation. Defaults to false.',
      },
      family: {
        type: 'boolean',
        description: 'Show family members for each match. Discovery still makes those siblings dispatchable when hidden. Defaults to false.',
      },
    },
    output: {
      schema: proxyResultSchema,
      render: (args, value) => {
        if (runtime.config.legacyResults) {
          // Legacy envelopes stay verbatim; only the cumulative discovery
          // list and resume handle are dropped from the rendered copy.
          const rendered = { ...(value as Record<string, unknown>) }
          delete rendered.allDiscoveredTools
          delete rendered.resume
          return [{ type: 'text', text: JSON.stringify(rendered) }]
        }
        return [{
          type: 'text',
          text: renderSearchText(value, {
            parameterDescriptions: args.tool_schema === true,
            family: args.family === true,
            dispatchToolName: runtime.config.dispatchToolName,
          }),
        }]
      },
      presentationMeta: (_args, value) => searchPresentationMeta(runtime, value),
    },
    isConcurrencySafe: () => true,
    execute: (args, exec) => executeSearch(runtime, args, exec),
  }))

  ctx.tools.register(defineTool({
    name: config.dispatchToolName,
    description: `Execute one deferred tool after ${config.toolName} discovery exposed its name: an exact match, a family member, or a Skill binding.${config.mode.includes('native-call') ? ` A schema-loaded tool may instead be called directly on the next step; this dispatcher remains available as the explicit fallback.` : ''} The target name goes in the top-level "tool" field and the target's parameters go in "arguments", for example {"tool":"example_tool","arguments":{"key":"value"}}. Omit "arguments" when the target takes no parameters. A program receives { protocol, tool, value }; value is the target canonical value and does not repeat rendered content.`,
    parameters: {
      tool: {
        type: 'string',
        required: true,
        description: `Exact target name exposed by discovery, at the top level of this call (not inside "arguments").`,
      },
      arguments: {
        type: 'object',
        additionalProperties: true,
        description: `Arguments object for that tool; omit it when the tool takes no parameters. Add a "name" property here only when the target tool declares one.`,
      },
    },
    output: {
      schema: proxyResultSchema,
      render: (_args, value) => proxyContent(value),
      presentationMeta: (args) => ({
        protocol: 'dsh-progressive-tools/dispatch-v1',
        tool: dispatchedName(runtime, args),
      }),
    },
    finalizeContent: (exec, result) => finalizeDispatchContent(runtime, exec, result),
    isConcurrencySafe: (args) => dispatchIsConcurrencySafe(runtime, args),
    execute: (args, exec) => executeDispatch(runtime, args, exec),
  }))

  if (runtime.config.resultBudget) {
    ctx.tools.register(defineTool({
      name: 'tool_result_read',
      description: 'Read the original text of a budgeted tool result by its ref. Use range or keyword search before asking for the full text.',
      parameters: {
        ref: { type: 'string', required: true, description: 'Reference from a budgeted tool result.' },
        mode: { type: 'string', enum: ['full', 'range', 'search'], description: 'Defaults to range.' },
        start: { type: 'integer', description: 'Inclusive character start for range.' },
        end: { type: 'integer', description: 'Exclusive character end for range.' },
        keyword: { type: 'string', description: 'Substring for search mode.' },
      },
      output: {
        schema: proxyResultSchema,
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      async execute(args, exec) {
        if (exec.agent === undefined) throw new Error('tool_result_read requires an agent-scoped execution')
        const mode = args.mode === 'full' || args.mode === 'search' ? args.mode : 'range'
        const read = readStoredResult(String(exec.agent.id), args.ref, {
          mode,
          ...(args.start === undefined ? {} : { start: args.start }),
          ...(args.end === undefined ? {} : { end: args.end }),
          ...(args.keyword === undefined ? {} : { keyword: args.keyword }),
        })
        if (!read.ok) throw new Error(read.message)
        return { protocol: 'dsh-progressive-tools/result-read-v1', text: read.text }
      },
    }))
  }

  ctx.tools.guard((execution) => {
    const agent = execution.agent
    if (agent === undefined) return undefined
    // Prepare lazily so calls arriving before the first assembly or
    // agent/created event are still classified against the deferred catalog.
    const state = prepareStableState(runtime, agent)
    if (state.ptcRoot) return undefined
    const target = classifyToolTarget(state, execution.name)
    if (target === 'disabled') {
      return `tool ${JSON.stringify(execution.name)} is not available`
    }
    if (execution.parent !== undefined && runtime.authorizedProxyParents.has(execution.parent.token)) {
      runtime.authorizedProxyParents.add(execution.token)
      return undefined
    }
    if (execution.name === 'run_code') return undefined
    if (target === 'stable-visible') return undefined
    if (target === 'stable-hidden') {
      return `tool ${JSON.stringify(execution.name)} is not available on this agent`
    }
    if (target === 'deferred') {
      if (runtime.config.mode.includes('native-call')
        && (state.directCallable.has(execution.name) || state.skillGranted.has(execution.name))) {
        return state.injectedNames.has(execution.name)
          ? undefined
          : `tool ${JSON.stringify(execution.name)} is not available on this agent`
      }
      return runtime.config.mode.includes('native-call')
        ? `tool ${JSON.stringify(execution.name)} is deferred; use ${runtime.config.toolName} to load its definition, then call it directly or dispatch it with ${runtime.config.dispatchToolName}`
        : `tool ${JSON.stringify(execution.name)} is deferred; use ${runtime.config.toolName} and ${runtime.config.dispatchToolName}`
    }
    if (target === 'unavailable') {
      return `tool ${JSON.stringify(execution.name)} is not available on this agent`
    }
    return undefined
  })
}

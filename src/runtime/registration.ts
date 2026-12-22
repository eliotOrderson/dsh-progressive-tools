/**
 * Tool registrations for both modes plus the stable-surface guard. Registration
 * happens once on install; every callback reads the live runtime config.
 */

import { defineTool } from '@deepseek-ai/dsh-tools'
import { renderSearchText } from '../render/search-text.js'
import { legacyStateMeta, legacySearchResultSchema, proxyContent, proxyResultSchema } from '../protocol/results.js'
import type { SearchResultValue } from '../types/index.js'
import { dispatchIsConcurrencySafe, dispatchedName, executeDispatch, finalizeDispatchContent } from './dispatch.js'
import { readStoredResult } from './result-budget.js'
import { executeLegacySearch, executeSearch, searchPresentationMeta } from './search-result.js'
import { prepareStableState } from './restriction.js'
import type { Runtime } from './install.js'

export function registerTools(runtime: Runtime): void {
  if (runtime.config.mode === 'stable-proxy') {
    registerStableTools(runtime)
    return
  }
  registerDynamicTools(runtime)
}

function registerStableTools(runtime: Runtime): void {
  const ctx = runtime.ctx
  const config = runtime.config
  ctx.tools.register(defineTool({
    name: config.toolName,
    description: `Inspect the deferred catalog before answering or acting when a request is unclear, uses an unfamiliar term, or names a system, service, device, host, account, repository, database, app, or other resource that no visible tool covers; when unsure whether a capability exists, search for it first. Use the request's own nouns, then dispatch the exact match with ${config.dispatchToolName}. Do not search merely to confirm a guessed name.`,
    parameters: {
      query: {
        type: 'string',
        description: "Task-oriented query built from the request's own nouns (any language). Include the object, action, or service involved. If nothing matches, retry once with a short English equivalent.",
      },
      action: {
        type: 'string',
        enum: ['search', 'status'],
        description: `Search definitions, or use status to list every deferred family and its member names. Defaults to search.${config.statusGrantsDiscovery ? ' Status also makes every listed name dispatchable.' : ' Browsing does not grant dispatch; search a listed name to load it.'}`,
      },
      max_results: {
        type: 'integer',
        description: `Maximum exact tool definitions to return; values are clamped between 1 and ${config.maxResults}.`,
      },
      reload: {
        type: 'boolean',
        description: 'Return full parameter schemas even when the same definition is already in the conversation.',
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
        return [{ type: 'text', text: renderSearchText(value, { full: args.reload === true }) }]
      },
      presentationMeta: (_args, value) => searchPresentationMeta(runtime, value),
    },
    isConcurrencySafe: () => true,
    execute: (args, exec) => executeSearch(runtime, args, exec),
  }))

  ctx.tools.register(defineTool({
    name: config.dispatchToolName,
    description: `Execute one deferred tool after ${config.toolName} discovery exposed its name: an exact match, a family member, a Skill binding, or a status listing that grants dispatch. The target name goes in the top-level "tool" field and the target's parameters go in "arguments", for example {"tool":"example_tool","arguments":{"key":"value"}}. Omit "arguments" when the target takes no parameters. A program receives { protocol, tool, value }; value is the target canonical value and does not repeat rendered content.`,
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
    if (state.disabledNames.has(execution.name)) {
      return `tool ${JSON.stringify(execution.name)} is not available`
    }
    if (execution.parent !== undefined && runtime.authorizedProxyParents.has(execution.parent.token)) {
      runtime.authorizedProxyParents.add(execution.token)
      return undefined
    }
    if (execution.name === 'run_code' || state.stableNames?.has(execution.name)) return undefined
    if (!state.progressive.catalog.tools.has(execution.name)) return undefined
    return `tool ${JSON.stringify(execution.name)} is deferred; use ${runtime.config.toolName} and ${runtime.config.dispatchToolName}`
  })
}

function registerDynamicTools(runtime: Runtime): void {
  const ctx = runtime.ctx
  const config = runtime.config
  ctx.tools.register(defineTool({
    name: config.toolName,
    description: 'Search the hidden tool catalog and activate only the relevant tool families. Use status to inspect active families or reset to release them.',
    parameters: {
      query: {
        type: 'string',
        description: 'Capability to find. Required for search; use task-oriented words.',
      },
      action: {
        type: 'string',
        enum: ['search', 'status', 'reset'],
        description: 'Search activates matching families; status inspects; reset releases them.',
      },
      max_results: {
        type: 'integer',
        description: `Maximum matches to return; values are clamped between 1 and ${config.maxResults}.`,
      },
    },
    output: {
      schema: legacySearchResultSchema,
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      presentationMeta: (_args, value) => legacyStateMeta(value as unknown as SearchResultValue),
    },
    execute: (args, exec) => executeLegacySearch(runtime, args, exec),
  }))
}

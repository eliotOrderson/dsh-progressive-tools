/**
 * Lifecycle wiring: prompt assembly, agent hooks, result bookkeeping, and the
 * cleanup effect. Every handler reads the live runtime config and state.
 */

import type { PreStepDecision } from '@deepseek-ai/dsh-agent'
import { discoveredFromSearchValue, isRecord, statusFromSearchValue } from '../protocol/events.js'
import { legacyResultFromExecution } from '../protocol/results.js'
import { ensureState, latestTurn } from './agent-state.js'
import { capabilitySummary, deferredToolForSection, discoverySectionText, shapeSdkSection } from './prompt.js'
import { restoreSnapshot, touchTool } from './progressive.js'
import { budgetDispatchContent, dropAgentResults, dropAllResults } from './result-budget.js'
import {
  disposeRestriction,
  installDynamicRestriction,
  prepareDynamicState,
  prepareStableState,
} from './restriction.js'
import type { Runtime } from './install.js'

export function registerEvents(runtime: Runtime): void {
  const ctx = runtime.ctx
  if (runtime.config.mode === 'stable-proxy') {
    ctx.systemPrompt.section({
      name: 'dsh-progressive-tools:discovery',
      order: 140,
      text: discoverySectionText(runtime.config),
    })
  }

  ctx.on('system-prompt/assemble', async (assembly, context, next) => {
    const resolved = await next()
    const agent = context.agent
    if (agent === undefined) return resolved
    const stable = runtime.config.mode === 'stable-proxy'
    const state = stable
      ? prepareStableState(runtime, agent)
      : prepareDynamicState(runtime, agent, latestTurn(agent))
    if (state.ptcRoot) {
      return {
        ...resolved,
        sections: resolved.sections.filter(section => section.name !== 'dsh-progressive-tools:discovery'),
      }
    }
    const visibleNames = stable
      ? new Set([...state.stableNames ?? [], 'run_code'])
      : new Set(agent.ctx.tools.getAll(agent).map(definition => definition.name))
    // Fixed and agent-scope names cannot be hidden, so their guidance stays.
    const disabledNames = state.disabledNames
    const deferredNames = stable
      ? new Set([...state.progressive.catalog.tools.keys(), ...disabledNames])
      : new Set<string>()
    const guidance = new Map<string, string>()
    const sections = []
    for (const section of resolved.sections) {
      const hidden = deferredToolForSection(section.name, stable ? deferredNames : disabledNames)
      // A disabled tool must not leave guidance in the prompt even when the
      // deployment asked to keep deferred guidance visible.
      if (hidden !== undefined && disabledNames.has(hidden)) continue
      const guided = stable && runtime.config.deferToolGuidance ? hidden : undefined
      if (guided !== undefined) {
        const previous = guidance.get(guided)
        guidance.set(guided, previous === undefined ? section.text : `${previous}\n\n${section.text}`)
        continue
      }
      sections.push(section.name === 'tools:sdk'
        ? { ...section, text: shapeSdkSection(state, visibleNames, section.text) }
        : section)
    }
    if (stable) {
      state.guidance.clear()
      for (const [name, text] of guidance) state.guidance.set(name, text)
      if (state.capabilityText === undefined) {
        state.capabilityText = capabilitySummary(
          state.progressive.catalog,
          runtime.config.capabilitySummaryCharacters,
        )
      }
      sections.push({
        name: 'dsh-progressive-tools:capabilities',
        order: 141,
        text: state.capabilityText,
      })
    }
    return {
      ...resolved,
      sections,
    }
  }, { prepend: true })

  ctx.on('agent/created', ({ agent }) => {
    if (runtime.config.mode === 'stable-proxy') prepareStableState(runtime, agent)
    else prepareDynamicState(runtime, agent, latestTurn(agent))
  }, { prepend: true })

  ctx.on('agent/inbox/claimed', ({ agent, turn }) => {
    // Preparing before assembly keeps a live `alwaysVisible` change ahead of the
    // tool snapshot this turn starts with.
    if (runtime.config.mode === 'stable-proxy') prepareStableState(runtime, agent)
    else prepareDynamicState(runtime, agent, turn)
  }, { prepend: true })

  ctx.on('agent/pre-step', async ({ agent, turn }, next): Promise<PreStepDecision> => {
    if (runtime.config.mode === 'dynamic') prepareDynamicState(runtime, agent, turn)
    return next()
  }, { prepend: true })

  ctx.on('tools/post-execute', async (exec, result, next) => {
    const decision = await next()
    if (!runtime.config.resultBudget || runtime.config.mode !== 'stable-proxy') return decision
    if (exec.name !== 'run_code' || exec.parent !== undefined || exec.agent === undefined) return decision
    if (result.isError || decision.kind !== 'accept' || Object.hasOwn(decision, 'value')) return decision
    const content = decision.content ?? result.content
    const text = content.map(block => block.type === 'text' ? block.text : '').join('')
    if (text.length <= runtime.config.resultBudgetCharacters) return decision
    const budgeted = budgetDispatchContent(
      String(exec.agent.id),
      'run_code',
      content,
      runtime.config.resultBudgetCharacters,
    )
    return {
      kind: 'accept',
      content: budgeted,
      ...(decision.additionalContexts === undefined ? {} : { additionalContexts: decision.additionalContexts }),
    }
  }, { prepend: true })

  ctx.on('tools/result', (exec, result) => {
    runtime.authorizedProxyParents.delete(exec.token)
    runtime.dispatchContent.delete(exec.token)
    if (!result.isError && isRecord(result.value) && typeof result.value.resume === 'string') {
      runtime.pendingCumulative.delete(result.value.resume)
    }
    const agent = exec.agent
    if (agent === undefined || result.isError) return
    const state = ensureState(runtime, agent)
    if (state.ptcRoot) return
    if (exec.name === runtime.config.toolName) {
      if (runtime.config.mode === 'stable-proxy') {
        for (const name of discoveredFromSearchValue(result.value) ?? []) state.discovered.add(name)
        if (statusFromSearchValue(result.value)) state.catalogListed = true
      } else {
        const value = legacyResultFromExecution(result)
        if (value !== undefined) restoreSnapshot(state.progressive, value.state)
        if (!state.catalogDirty) installDynamicRestriction(runtime, state)
      }
      return
    }
    if (exec.name === 'skill') {
      runtime.applySkillBinding(state, exec.arguments, state.progressive.currentTurn)
      if (runtime.config.mode === 'dynamic' && !state.catalogDirty) installDynamicRestriction(runtime, state)
      return
    }
    if (runtime.config.mode === 'dynamic') touchTool(state.progressive, exec.name, state.progressive.currentTurn)
  })

  ctx.on('tools/change', () => {
    if (runtime.restrictionMutationDepth > 0) return
    for (const state of runtime.liveStates) state.catalogDirty = true
  })

  ctx.on('agent/disposed', ({ agent }) => {
    const state = runtime.states.get(agent)
    if (state === undefined) return
    disposeRestriction(runtime, state)
    dropAgentResults(String(agent.id))
    runtime.states.delete(agent)
    runtime.liveStates.delete(state)
  })

  ctx.effect(() => () => {
    for (const state of runtime.liveStates) disposeRestriction(runtime, state)
    runtime.liveStates.clear()
    runtime.authorizedProxyParents.clear()
    runtime.pendingCumulative.clear()
    runtime.dispatchContent.clear()
    dropAllResults()
  }, 'dsh-progressive-tools.agent-state')
}

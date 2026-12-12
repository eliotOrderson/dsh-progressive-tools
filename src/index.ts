/**
 * Cache-stable progressive disclosure for the DeepSeek Harness tool registry.
 *
 * The default mode keeps one byte-stable model-facing surface and dispatches
 * deferred tools through the ordinary Harness execution pipeline. A legacy
 * dynamic mode remains available for deployments that require native schemas.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Config } from './config/schema.js'
import { install } from './runtime/install.js'

export { buildCatalog, estimateSchemaTokens, searchCatalog, searchTools } from './catalog/index.js'
export {
  activateGroups,
  createProgressiveState,
  expireGroups,
  proposeSearch,
  restoreSnapshot,
  snapshotState,
  touchTool,
} from './runtime/progressive.js'
export { Config } from './config/schema.js'
export { resolveConfig } from './config/resolve.js'
export type {
  ActiveGroupState,
  CatalogTool,
  DeferredGroupSummary,
  DeferredToolMatch,
  ProgressiveMode,
  ProxySearchResultValue,
  ResolvedConfig,
  SearchMatch,
  SearchResultValue,
  SkillBindingConfig,
  StateSnapshot,
  ToolCatalog,
  ToolGroup,
  ToolGroupConfig,
  ToolSchemaView,
} from './types/index.js'

export const name = 'dsh-progressive-tools'
export const inject = ['tools', 'systemPrompt']

/**
 * Register the plugin.
 * @param ctx - plugin context.
 * @param input - raw user config; `install` resolves it and keeps the raw
 *   object so the volatile `alwaysVisible` read observes live writes.
 */
export function apply(ctx: Context, input: Config): void {
  install(ctx, input)
}

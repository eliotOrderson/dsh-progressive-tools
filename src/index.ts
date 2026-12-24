/**
 * Cache-stable progressive disclosure for the DeepSeek Harness tool registry.
 *
 * The default mode set enables native-call and stable-proxy together. Native-call
 * keeps one byte-stable model-facing surface, admits search-loaded direct calls
 * through the ordinary Harness execution pipeline, and keeps the dispatcher
 * available. stable-proxy is the dispatcher-only fallback for hosts without the
 * admission patch.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Config } from './config/schema.js'
import { install } from './runtime/install.js'

export { buildCatalog, estimateSchemaTokens, searchCatalog, searchTools } from './catalog/index.js'
export { Config } from './config/schema.js'
export { resolveConfig } from './config/resolve.js'
export type {
  CatalogTool,
  DeferredToolMatch,
  ProgressiveMode,
  ProxySearchResultValue,
  ResolvedConfig,
  SearchMatch,
  SkillBindingConfig,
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
 *   object so the volatile surface fields observe live writes.
 */
export function apply(ctx: Context, input: Config): void {
  install(ctx, input)
}

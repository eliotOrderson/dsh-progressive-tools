import type { Context } from '@deepseek-ai/cordis'
import SessionDataPersisted from '@deepseek-ai/dsh-session-data-persisted'
import SessionProjection from '@deepseek-ai/dsh-session-projection'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeExecutor from '@deepseek-ai/dsh-tool-registry-native'

export async function mountCore(ctx: Context, options: { root?: 'native' | 'none' } = {}): Promise<void> {
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionDataPersisted)
  await ctx.plugin(SessionProjection)
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(ToolRuntime)
  if (options.root !== 'none') await ctx.plugin(NativeExecutor)
}

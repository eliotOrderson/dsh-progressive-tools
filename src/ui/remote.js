import { REMOTE } from './bootstrap.js'
import { withTimeout } from './utils.js'

export async function callRemote(ctx, method, args) {
  const connection = ctx.connection
  const rpc = connection === undefined || connection === null ? undefined : connection.rpc
  if (rpc === undefined || rpc === null || typeof rpc.call !== 'function') throw new Error('connection unavailable')
  const answer = await withTimeout(rpc.call('/api', `${REMOTE}/${method}`, { args }), 15000)
  if (!answer || answer.ok !== true) throw new Error(answer && answer.error && answer.error.message ? answer.error.message : 'request failed')
  return answer.value
}

export async function loadTools(ctx) {
  const catalog = await callRemote(ctx, 'catalog', {})
  if (!catalog || !Array.isArray(catalog.tools) || !Array.isArray(catalog.patterns)) throw new Error('unexpected catalog response')
  return catalog
}

export async function loadSessionCatalog(ctx, sessionId) {
  const catalog = await callRemote(ctx, 'sessionCatalog', { sessionId })
  if (!catalog || !Array.isArray(catalog.tools) || !Array.isArray(catalog.overrides) || !catalog.search) {
    throw new Error('unexpected session catalog response')
  }
  return catalog
}

export async function saveSessionTool(ctx, sessionId, name, state) {
  const result = await callRemote(ctx, 'setSessionTool', { sessionId, name, state })
  if (!result || result.saved !== true || !Array.isArray(result.overrides)) {
    throw new Error('unexpected session tool response')
  }
  return result
}

export async function clearSessionTools(ctx, sessionId) {
  const result = await callRemote(ctx, 'clearSessionTools', { sessionId })
  if (!result || result.saved !== true || !Array.isArray(result.overrides)) {
    throw new Error('unexpected session reset response')
  }
  return result
}

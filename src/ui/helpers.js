/** Mirror of the Host wildcard matcher in `src/config/patterns.ts`. */
function wildcard(pattern) {
  const escaped = String(pattern).replace(/[|\\{}()[\]^$+?.]/g, '\\$&')
  return new RegExp(`^${escaped.replaceAll('*', '.*')}$`, 'i')
}

function matches(name, patterns) {
  return patterns.some(pattern => wildcard(pattern).test(name))
}

/** The names the page currently shows as on or off, from its live list. */
function surfaceNames(tools, patterns, autoload) {
  const set = new Set()
  for (const tool of tools) {
    if (tool.fixed || autoload === true || matches(tool.name, patterns)) set.add(tool.name)
  }
  return set
}

function messageOf(problem) {
  if (problem !== null && typeof problem === 'object' && typeof problem.message === 'string' && problem.message !== '') return problem.message
  return String(problem)
}

/**
 * Rewrite the visibility patterns for one toggle while keeping the ones the
 * user never contradicted. A pattern survives only if every tool it covers
 * stays enabled; otherwise the remaining matches become exact names.
 */
function nextPatterns(tools, patterns, autoload, name, enabled) {
  const currently = surfaceNames(tools, patterns, autoload)
  if (enabled) currently.add(name)
  else currently.delete(name)
  const kept = []
  for (const pattern of patterns) {
    const covered = tools.filter(tool => !tool.fixed && matches(tool.name, [pattern]))
    if (covered.every(tool => currently.has(tool.name))) kept.push(pattern)
  }
  for (const tool of tools) {
    if (tool.fixed || !currently.has(tool.name)) continue
    if (matches(tool.name, kept)) continue
    kept.push(tool.name)
  }
  return kept
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`request timed out after ${ms}ms`)), ms)
    promise.then(
      (value) => { clearTimeout(timer); resolve(value) },
      (problem) => { clearTimeout(timer); reject(problem) },
    )
  })
}

function sameList(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

async function callRemote(ctx, method, args) {
  const connection = ctx.connection
  const rpc = connection === undefined || connection === null ? undefined : connection.rpc
  if (rpc === undefined || rpc === null || typeof rpc.call !== 'function') throw new Error('connection unavailable')
  const answer = await withTimeout(rpc.call('/api', `${REMOTE}/${method}`, { args }), 15000)
  if (!answer || answer.ok !== true) throw new Error(answer && answer.error && answer.error.message ? answer.error.message : 'request failed')
  return answer.value
}

async function loadTools(ctx) {
  const catalog = await callRemote(ctx, 'catalog', {})
  if (!catalog || !Array.isArray(catalog.tools) || !Array.isArray(catalog.patterns)) throw new Error('unexpected catalog response')
  return catalog
}

function mountStyles() {
  if (typeof document === 'undefined') return () => {}
  if (document.querySelector(`style[data-plugin-css="${STYLE_ID}"]`) !== null) return () => {}
  const tag = document.createElement('style')
  tag.dataset.plugin = 'dsh-progressive-tools'
  tag.dataset.pluginCss = STYLE_ID
  tag.textContent = CSS
  document.head.append(tag)
  return () => tag.remove()
}

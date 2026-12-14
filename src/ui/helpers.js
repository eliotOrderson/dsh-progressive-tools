/** Mirror of the Host wildcard matcher in `src/config/patterns.ts`. */
function wildcard(pattern) {
  const escaped = String(pattern).replace(/[|\\{}()[\]^$+?.]/g, '\\$&')
  return new RegExp(`^${escaped.replaceAll('*', '.*')}$`, 'i')
}

function matches(name, patterns) {
  return patterns.some(pattern => wildcard(pattern).test(name))
}

/** The names the page currently shows as enabled, from its live lists. */
function surfaceNames(tools, patterns, autoload, disabled) {
  const set = new Set()
  for (const tool of tools) {
    if (!tool.fixed && disabled.has(tool.name)) continue
    if (tool.fixed || autoload === true || matches(tool.name, patterns)) set.add(tool.name)
  }
  return set
}

function messageOf(problem) {
  if (problem !== null && typeof problem === 'object' && typeof problem.message === 'string' && problem.message !== '') return problem.message
  return String(problem)
}

/**
 * Apply one tri-state change and rewrite the visibility patterns while keeping
 * the ones the user never contradicted. A pattern survives only if every tool
 * it covers is still enabled; otherwise the remaining matches become exact
 * names. Disabled names are never matched, so a covering wildcard cannot bring
 * one back.
 */
function nextSurface(tools, patterns, disabled, autoload, name, state) {
  const target = tools.find(tool => tool.name === name)
  if (target === undefined || target.fixed) {
    return { visible: [...patterns], disabled: [...disabled] }
  }
  const nextDisabled = new Set(disabled)
  if (state === 'disabled') nextDisabled.add(name)
  else nextDisabled.delete(name)
  const currently = surfaceNames(tools, patterns, autoload, nextDisabled)
  if (state === 'enabled') currently.add(name)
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
  return { visible: kept, disabled: [...nextDisabled].sort() }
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

import { sameList } from '../utils.js'

/**
 * Poll the Host surface until one write is observed or the deadline passes.
 * A config write may still race the answer, so the reloaded Host state — not
 * the promise — decides whether the write landed.
 */
export async function pollSave(options) {
  const { alive, loadCatalog, saveTools, updated, onCatalog, onPatterns, onDisabled } = options
  let outcome = null
  Promise.resolve()
    .then(() => saveTools(updated))
    .then((result) => { outcome = { ok: true, result } }, (problem) => { outcome = { ok: false, problem } })
  const deadline = Date.now() + 12000
  for (;;) {
    if (!alive.current) return { settled: false }
    if (outcome !== null && outcome.ok) {
      const result = outcome.result
      if (result && Array.isArray(result.patterns)) onPatterns(result.patterns)
      if (result && Array.isArray(result.disabled)) onDisabled(result.disabled)
      return { settled: true, saved: true }
    }
    let current = null
    try { current = await loadCatalog() } catch {}
    if (!alive.current) return { settled: false }
    if (current !== null) {
      onCatalog(current)
      const currentDisabled = Array.isArray(current.disabled) ? current.disabled : []
      if (sameList(current.patterns, updated.visible)
        && sameList(currentDisabled, updated.disabled)) {
        return { settled: true, saved: true }
      }
      if (outcome !== null) {
        if (outcome.ok) {
          const result = outcome.result
          if (result && Array.isArray(result.patterns)) onPatterns(result.patterns)
          if (result && Array.isArray(result.disabled)) onDisabled(result.disabled)
          return { settled: true, saved: true }
        }
        return { settled: true, saved: false, outcome }
      }
    }
    if (Date.now() >= deadline) return { settled: true, saved: false, outcome }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
}

/**
 * Group the pending tools by the host-provided group ids. The host classifies;
 * the page only counts and renders, so a new tool family cannot drift between
 * the request surface and this page.
 */
export function groupPending(tools, groups) {
  const byId = new Map(groups.map(group => [group.id, group]))
  const builtin = new Map()
  const plugins = new Map()
  for (const tool of tools) {
    const group = byId.get(tool.group)
    const kind = group?.kind ?? 'plugin'
    const target = kind === 'builtin' ? builtin : plugins
    const id = group?.id ?? 'plugin:other'
    let entry = target.get(id)
    if (entry === undefined) {
      entry = {
        id,
        kind,
        label: group?.label ?? null,
        labelKey: group?.labelKey ?? null,
        tools: [],
      }
      target.set(id, entry)
    }
    entry.tools.push(tool)
  }
  const ordered = (kind) => {
    const target = kind === 'builtin' ? builtin : plugins
    const listed = groups
      .filter(group => group.kind === kind)
      .map(group => target.get(group.id))
      .filter(entry => entry !== undefined)
    const seen = new Set(listed.map(entry => entry.id))
    const leftovers = [...target.values()].filter(entry => !seen.has(entry.id))
    return [...listed, ...leftovers]
  }
  return { builtin: ordered('builtin'), plugins: ordered('plugin') }
}

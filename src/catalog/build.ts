import { matchesToolName } from '../config/patterns.js'
import { normalize } from './tokenize.js'
import type {
  CatalogTool,
  ToolCatalog,
  ToolGroup,
  ToolGroupConfig,
  ToolSchemaView,
} from '../types/index.js'

function parameterKeys(value: unknown): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return []
  const record = value as Record<string, unknown>
  const own = Object.keys(record)
  return [...own, ...Object.values(record).flatMap(parameterKeys)]
}

function schemaSearchText(value: unknown): string {
  if (value === null || typeof value !== 'object') return typeof value === 'string' ? value : ''
  if (Array.isArray(value)) return value.map(schemaSearchText).join(' ')
  return Object.entries(value as Record<string, unknown>)
    .flatMap(([key, child]) => [key, schemaSearchText(child)])
    .join(' ')
}

export function estimateSchemaTokens(schema: ToolSchemaView, charactersPerToken: number): number {
  return Math.max(1, Math.ceil(JSON.stringify(schema).length / charactersPerToken))
}

function createCatalogTool(schema: ToolSchemaView, charactersPerToken: number): CatalogTool {
  return {
    ...schema,
    estimatedTokens: estimateSchemaTokens(schema, charactersPerToken),
    searchText: normalize(`${schema.name} ${schema.description} ${parameterKeys(schema.parameters).join(' ')} ${schemaSearchText(schema.parameters)}`),
  }
}

function createGroup(
  id: string,
  description: string,
  aliases: readonly string[],
  tools: readonly CatalogTool[],
  automatic = false,
): ToolGroup {
  return {
    id,
    description,
    aliases,
    tools,
    estimatedTokens: tools.reduce((total, tool) => total + tool.estimatedTokens, 0),
    searchText: normalize(`${id} ${description} ${aliases.join(' ')} ${tools.map(tool => tool.searchText).join(' ')}`),
    automatic,
  }
}

/**
 * Prefixes shared by unrelated tools across plugins. Merging on them would
 * bundle strangers (get_goal with get_image_generation_task), so these tools
 * stay single-tool groups instead.
 */
const GENERIC_AUTO_PREFIXES: ReadonlySet<string> = new Set([
  'get', 'set', 'list', 'create', 'delete', 'update', 'add', 'remove',
  'cancel', 'run', 'start', 'stop', 'send', 'read', 'write', 'new', 'check',
])

function automaticGroupId(name: string, prefixCounts: ReadonlyMap<string, number>): string {
  const prefix = name.includes('_') ? name.slice(0, name.indexOf('_')) : name
  if (GENERIC_AUTO_PREFIXES.has(prefix)) return name
  return (prefixCounts.get(prefix) ?? 0) >= 2 ? prefix : name
}

export function buildCatalog(
  schemas: readonly ToolSchemaView[],
  configuredGroups: readonly ToolGroupConfig[],
  charactersPerToken: number,
  excludedNames: ReadonlySet<string> = new Set(),
): ToolCatalog {
  const tools = new Map<string, CatalogTool>()
  for (const schema of schemas) {
    if (!excludedNames.has(schema.name)) tools.set(schema.name, createCatalogTool(schema, charactersPerToken))
  }

  const assigned = new Set<string>()
  const groups = new Map<string, ToolGroup>()
  for (const config of configuredGroups) {
    const members = [...tools.values()].filter(tool =>
      !assigned.has(tool.name)
      && matchesToolName(tool.name, config.include)
      && !matchesToolName(tool.name, config.exclude ?? []),
    )
    if (members.length === 0) continue
    for (const tool of members) assigned.add(tool.name)
    groups.set(config.id, createGroup(
      config.id,
      config.description ?? `${config.id} tools`,
      config.aliases ?? [],
      members,
    ))
  }

  const unassigned = [...tools.values()].filter(tool => !assigned.has(tool.name))
  const prefixCounts = new Map<string, number>()
  for (const tool of unassigned) {
    const prefix = tool.name.includes('_') ? tool.name.slice(0, tool.name.indexOf('_')) : tool.name
    prefixCounts.set(prefix, (prefixCounts.get(prefix) ?? 0) + 1)
  }
  const automatic = new Map<string, CatalogTool[]>()
  for (const tool of unassigned) {
    const id = automaticGroupId(tool.name, prefixCounts)
    const bucket = automatic.get(id) ?? []
    bucket.push(tool)
    automatic.set(id, bucket)
  }
  for (const [id, members] of [...automatic.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    let safeId = id
    while (groups.has(safeId)) safeId = `auto:${safeId}`
    groups.set(safeId, createGroup(safeId, members.length > 1 ? `${id} tool family` : members[0]!.description, [], members, true))
  }

  const toolToGroup = new Map<string, string>()
  for (const group of groups.values()) {
    for (const tool of group.tools) toolToGroup.set(tool.name, group.id)
  }
  return {
    tools,
    groups,
    toolToGroup,
    totalEstimatedTokens: [...tools.values()].reduce((total, tool) => total + tool.estimatedTokens, 0),
  }
}

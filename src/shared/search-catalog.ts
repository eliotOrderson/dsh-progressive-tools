/**
 * A JSON-safe form of the discovery catalog. The Host builds it with the same
 * grouping and token estimates the model search uses; the page hydrates it and
 * runs the existing search ranker without shipping every parameter schema.
 */

import type { CatalogTool, ToolCatalog, ToolGroup } from '../types/catalog.js'

export interface SearchCatalogTool {
  readonly name: string
  readonly description: string
  readonly estimatedTokens: number
  readonly searchText: string
}

export interface SearchCatalogGroup {
  readonly id: string
  readonly description: string
  readonly aliases: readonly string[]
  readonly estimatedTokens: number
  readonly searchText: string
  readonly automatic: boolean
  readonly tools: readonly string[]
}

export interface SearchCatalogIndex {
  readonly tools: readonly SearchCatalogTool[]
  readonly groups: readonly SearchCatalogGroup[]
  readonly totalEstimatedTokens: number
}

export function indexFromCatalog(catalog: ToolCatalog): SearchCatalogIndex {
  return {
    tools: [...catalog.tools.values()].map(tool => ({
      name: tool.name,
      description: tool.description,
      estimatedTokens: tool.estimatedTokens,
      searchText: tool.searchText,
    })),
    groups: [...catalog.groups.values()].map(group => ({
      id: group.id,
      description: group.description,
      aliases: [...group.aliases],
      estimatedTokens: group.estimatedTokens,
      searchText: group.searchText,
      automatic: group.automatic,
      tools: group.tools.map(tool => tool.name),
    })),
    totalEstimatedTokens: catalog.totalEstimatedTokens,
  }
}

export function catalogFromIndex(index: SearchCatalogIndex): ToolCatalog {
  const tools = new Map<string, CatalogTool>()
  for (const tool of index.tools) {
    tools.set(tool.name, { ...tool, parameters: {} })
  }
  const groups = new Map<string, ToolGroup>()
  const toolToGroup = new Map<string, string>()
  for (const group of index.groups) {
    const members = group.tools.flatMap((name) => {
      const tool = tools.get(name)
      return tool === undefined ? [] : [tool]
    })
    groups.set(group.id, { ...group, tools: members })
    for (const tool of members) toolToGroup.set(tool.name, group.id)
  }
  return {
    tools,
    groups,
    toolToGroup,
    totalEstimatedTokens: index.totalEstimatedTokens,
  }
}

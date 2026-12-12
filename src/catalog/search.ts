import {
  allowsNameLookup,
  aliasTerms,
  cleanQuery,
  isExactNameQuery,
  matchesLabel,
  NAME_HIT_QUERIES,
  normalize,
  queryTerms,
  tokens,
} from './tokenize.js'
import type {
  CatalogTool,
  DeferredToolMatch,
  SearchMatch,
  ToolCatalog,
  ToolGroup,
} from '../types/index.js'

function hasCatalogNameHit(catalog: ToolCatalog, query: string): boolean {
  const literal = cleanQuery(query).toLowerCase()
  const normalizedQuery = normalize(query)
  if (normalizedQuery === '') return false
  for (const name of catalog.tools.keys()) {
    if (name.toLowerCase() === literal) return true
    if (normalize(name).includes(normalizedQuery)) return true
  }
  for (const group of catalog.groups.values()) {
    if (group.id.toLowerCase() === literal) return true
    if (group.aliases.some(alias => alias.toLowerCase() === literal)) return true
    if (normalize(group.id) === normalizedQuery) return true
    if (group.aliases.some(alias => normalize(alias) === normalizedQuery)) return true
  }
  return false
}

function skipUnmatchedExactName(catalog: ToolCatalog, query: string): boolean {
  return isExactNameQuery(query) && !hasCatalogNameHit(catalog, query)
}

function scoreGroup(group: ToolGroup, query: string): number {
  const normalizedQuery = normalize(query)
  if (normalizedQuery === '') return 0
  const queryTokens = tokens(query)
  const labels = [group.id, ...group.aliases, ...group.tools.map(tool => tool.name)]
    .map(normalize)
    .filter(label => label !== '')
  const groupTokens = new Set(tokens(`${group.id} ${group.aliases.join(' ')}`))
  const toolNameTokens = new Set(group.tools.flatMap(tool => tokens(tool.name)))
  const descriptionTokens = new Set(tokens(`${group.description} ${group.tools.map(tool => tool.description).join(' ')}`))
  let score = 0
  if (normalize(group.id) === normalizedQuery) score += 120
  if (group.aliases.some(alias => normalize(alias) === normalizedQuery)) score += 110
  if (group.tools.some(tool => normalize(tool.name) === normalizedQuery)) score += 100
  if (labels.some(label => normalizedQuery.includes(label))) score += 36
  if (group.searchText.includes(normalizedQuery)) score += 24
  for (const token of queryTokens) {
    if (groupTokens.has(token)) score += 20
    if (toolNameTokens.has(token)) score += 12
    if (descriptionTokens.has(token)) score += 4
  }
  return score
}

export function searchCatalog(catalog: ToolCatalog, query: string, limit: number): SearchMatch[] {
  if (skipUnmatchedExactName(catalog, query)) return []
  const normalizedQuery = normalize(query)
  const functionWordOnly = queryTerms(query).length === 0 && aliasTerms(normalizedQuery).length === 0
  const named = (group: ToolGroup): boolean => normalize(group.id) === normalizedQuery
    || group.aliases.some(alias => normalize(alias) === normalizedQuery)
  return [...catalog.groups.values()]
    .filter(group => !functionWordOnly || named(group))
    .filter(group => !group.automatic || !functionWordOnly || allowsNameLookup(query, normalizedQuery))
    .map(group => ({ group, score: scoreGroup(group, query) }))
    .filter(candidate => candidate.score > 0)
    .sort((left, right) => right.score - left.score
      || left.group.estimatedTokens - right.group.estimatedTokens
      || left.group.id.localeCompare(right.group.id))
    .slice(0, limit)
    .map(({ group, score }) => ({
      group: group.id,
      description: group.description.slice(0, 180),
      score,
      estimatedTokens: group.estimatedTokens,
      tools: [...group.tools].sort(byName).map(tool => tool.name),
    }))
}

function dropLowRelevance(
  ranked: readonly { tool: CatalogTool; score: number; group: string }[],
  queryTokens: readonly string[],
): { tool: CatalogTool; score: number; group: string }[] {
  const top = ranked[0]
  if (top === undefined) return []
  const floor = top.score * 0.15
  return ranked.filter((candidate, index) => {
    if (index === 0) return true
    if (candidate.score >= floor) return true
    return tokens(candidate.tool.name).some(token => queryTokens.includes(token))
  })
}

function termFrequency(documentTokens: readonly string[], term: string): number {
  return documentTokens.reduce((count, token) => count + (token === term ? 1 : 0), 0)
}

function byName(left: CatalogTool, right: CatalogTool): number {
  return left.estimatedTokens - right.estimatedTokens || left.name.localeCompare(right.name)
}

function nameHitMatches(
  catalog: ToolCatalog,
  query: string,
  normalizedQuery: string,
  limit: number,
): DeferredToolMatch[] {
  const tools = [...catalog.tools.values()].sort(byName)
  const literal = cleanQuery(query).toLowerCase()
  const literalTools = tools.filter(tool => tool.name.toLowerCase() === literal)
  if (literalTools.length > 0) return literalTools.slice(0, limit).map(tool => toolMatch(catalog, tool, 160))
  const literalMembers = [...catalog.groups.values()]
    .filter(group => {
      if (group.id.toLowerCase() !== literal
        && !group.aliases.some(alias => alias.toLowerCase() === literal)) return false
      return !group.automatic || allowsNameLookup(query, normalizedQuery)
    })
    .flatMap(group => group.tools)
    .sort(byName)
  if (literalMembers.length > 0) return literalMembers.slice(0, limit).map(tool => toolMatch(catalog, tool, 100))
  const exact = tools.filter(tool => normalize(tool.name) === normalizedQuery)
  if (exact.length > 0) return exact.slice(0, limit).map(tool => toolMatch(catalog, tool, 160))
  const members = [...catalog.groups.values()]
    .filter(group => {
      if (normalize(group.id) !== normalizedQuery
        && !group.aliases.some(alias => normalize(alias) === normalizedQuery)) return false
      return !group.automatic || allowsNameLookup(query, normalizedQuery)
    })
    .flatMap(group => group.tools)
    .sort(byName)
  if (members.length > 0) return members.slice(0, limit).map(tool => toolMatch(catalog, tool, 100))
  if (!allowsNameLookup(query, normalizedQuery)) return []
  const prefix = `${normalizedQuery} `
  return tools
    .filter(tool => normalize(tool.name).startsWith(prefix))
    .slice(0, limit)
    .map(tool => toolMatch(catalog, tool, 120))
}

function toolMatch(catalog: ToolCatalog, tool: CatalogTool, score: number): DeferredToolMatch {
  const group = catalog.toolToGroup.get(tool.name) ?? tool.name
  return {
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
    group,
    score: Math.round(score * 100) / 100,
    estimatedTokens: tool.estimatedTokens,
    groupTools: [...catalog.groups.get(group)?.tools ?? [tool]]
      .sort(byName)
      .map(member => member.name),
  }
}

/**
 * Rank individual tools with exact-name bonuses and a compact BM25-style score.
 * Definitions, parameter descriptions, enums, and nested property names all
 * participate in the searchable document.
 */
export function searchTools(catalog: ToolCatalog, query: string, limit: number): DeferredToolMatch[] {
  const normalizedQuery = normalize(query)
  if (normalizedQuery === '') return []
  // An unmatched identifier must not dump unrelated schemas. Shared tokens
  // such as "tool" otherwise fill maxResults and inflate later turns.
  if (skipUnmatchedExactName(catalog, query)) return []
  const queryTokens = queryTerms(query)
  const expandedTokens = [...new Set([...queryTokens, ...aliasTerms(normalizedQuery)])]
  if (expandedTokens.length === 0 || NAME_HIT_QUERIES.has(normalizedQuery)) {
    // Function words alone match nothing unless they name a registered tool
    // (how_to) or a family alias. Abbreviations such as "US" skip lexical
    // ranking so a pronoun in a description cannot claim the query.
    return nameHitMatches(catalog, query, normalizedQuery, limit)
  }

  const documents = [...catalog.tools.values()].map(tool => ({
    tool,
    group: catalog.groups.get(catalog.toolToGroup.get(tool.name) ?? ''),
    text: '',
    tokens: [] as string[],
  }))
  for (const document of documents) {
    const groupText = document.group === undefined
      ? ''
      : `${document.group.id} ${document.group.description} ${document.group.aliases.join(' ')}`
    document.text = normalize(`${document.tool.searchText} ${groupText}`)
    document.tokens = tokens(document.text)
  }
  const averageLength = documents.length === 0
    ? 1
    : documents.reduce((total, document) => total + document.tokens.length, 0) / documents.length
  const k1 = 1.2
  const b = 0.75
  const documentFrequency = new Map<string, number>()
  for (const term of expandedTokens) {
    let count = 0
    for (const document of documents) {
      if (document.tokens.includes(term)) count += 1
    }
    documentFrequency.set(term, count)
  }

  const ranked = documents
    .map(({ tool, group, text, tokens: documentTokens }) => {
      let score = 0
      const normalizedName = normalize(tool.name)
      if (normalizedName === normalizedQuery) score += 160
      else if (normalizedName.includes(normalizedQuery)) score += 48
      if (text.includes(normalizedQuery)) score += 20
      const labels = [group?.id ?? '', ...group?.aliases ?? []]
        .map(normalize)
        .filter(label => label !== '')
      if (labels.some(label => matchesLabel(normalizedQuery, label))) score += 40

      for (const term of expandedTokens) {
        const frequency = termFrequency(documentTokens, term)
        if (frequency === 0) continue
        const inverseFrequency = Math.log(
          1 + (documents.length - (documentFrequency.get(term) ?? 0) + 0.5) / ((documentFrequency.get(term) ?? 0) + 0.5),
        )
        const denominator = frequency + k1 * (1 - b + b * documentTokens.length / averageLength)
        score += inverseFrequency * (frequency * (k1 + 1)) / denominator * 10
        if (tokens(tool.name).includes(term)) score += 18
      }

      return {
        tool,
        score,
        group: catalog.toolToGroup.get(tool.name) ?? tool.name,
      }
    })
    .filter(candidate => candidate.score > 0)
    .sort((left, right) => right.score - left.score
      || left.tool.estimatedTokens - right.tool.estimatedTokens
      || left.tool.name.localeCompare(right.tool.name))
  const exact = ranked.find(candidate => normalize(candidate.tool.name) === normalizedQuery)
  // An exact registered name is the target. Do not append the next lexical neighbor.
  const selected = exact !== undefined
    ? [exact]
    : dropLowRelevance(ranked, queryTokens).slice(0, limit)
  return selected.map(({ tool, score }) => toolMatch(catalog, tool, score))
}

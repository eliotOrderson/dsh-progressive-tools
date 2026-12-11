/**
 * Model-facing rendering for search results. The canonical value stays JSON
 * for programs and resume; the model gets plain text because JSON Schema
 * boilerplate dominates the cost of a multi-match result. Complex parameter
 * trees still include their schema: a flattened signature would hide required
 * nested fields.
 */

const DESCRIPTION_LIMIT = 140
const GUIDANCE_LIMIT = 120
const GROUP_DESCRIPTION_LIMIT = 120

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** Truncate by code points so a surrogate pair never splits. */
function truncateChars(value: string, limit: number): string {
  const characters = Array.from(value)
  if (characters.length <= limit) return value
  return `${characters.slice(0, limit - 1).join('').trimEnd()}…`
}

const ABBREVIATIONS = new Set([
  'e.g', 'i.e', 'etc', 'vs', 'mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'jr', 'sr',
  'approx', 'fig', 'no', 'vol', 'al',
])

/** Earliest sentence end that is not an abbreviation, or -1. */
function sentenceEnd(flat: string): number {
  let boundary = flat.search(/[。！？]/u)
  for (const match of flat.matchAll(/[.!?](?=\s)/gu)) {
    const index = match.index
    const token = /([A-Za-z0-9.]+)$/u.exec(flat.slice(Math.max(0, index - 12), index))?.[1] ?? ''
    if (token.length === 1 || /^\d+$/u.test(token) || ABBREVIATIONS.has(token.toLowerCase())) continue
    if (boundary === -1 || index < boundary) boundary = index
    break
  }
  return boundary
}

/** Flattened description, capped so one tool stays one line. */
function oneLine(value: unknown, limit = DESCRIPTION_LIMIT): string | undefined {
  const source = text(value)
  if (source === undefined) return undefined
  const flat = source.replace(/\s+/gu, ' ').trim()
  if (flat.length <= limit) return flat
  const boundary = sentenceEnd(flat)
  return truncateChars(boundary > 0 ? flat.slice(0, boundary + 1) : flat, limit)
}

function scalarType(type: unknown): boolean {
  return type === 'string' || type === 'number' || type === 'integer'
    || type === 'boolean' || type === 'null' || type === 'undefined'
}

const FLAT_KEYS = new Set(['type', 'description', 'enum', 'items'])

/**
 * A property whose signature alone is faithful: bare scalars, enums of
 * scalars, and arrays of those. Constraint keywords such as `pattern`,
 * `format`, or `minimum` need the canonical schema line.
 */
function flatProperty(property: unknown): boolean {
  if (!isRecord(property)) return false
  if (Object.keys(property).some(key => !FLAT_KEYS.has(key))) return false
  if (Array.isArray(property.enum)) return property.enum.every(item => item === null || typeof item !== 'object')
  if (property.type === 'array') return flatProperty(property.items)
  return scalarType(property.type)
}

/** Whether the model needs the canonical schema to call this tool correctly. */
function schemaRequired(parameters: unknown): boolean {
  if (!isRecord(parameters)) return true
  if (parameters.additionalProperties !== undefined && parameters.additionalProperties !== false) return true
  if (!isRecord(parameters.properties)) return true
  return Object.values(parameters.properties).some(property => !flatProperty(property))
}

function schemaType(property: unknown): string {
  if (!isRecord(property)) return 'any'
  if (Array.isArray(property.enum)) return property.enum.map(value => JSON.stringify(value)).join(' | ')
  const type = property.type
  if (Array.isArray(type)) return type.filter(item => typeof item === 'string').join(' | ')
  if (type === 'array' && isRecord(property.items)) return `array<${schemaType(property.items)}>`
  return typeof type === 'string' ? type : 'any'
}

/** `name?: type` list; `?` marks optional, enums render as `"a" | "b"`. */
function parameterList(parameters: unknown): string {
  if (!isRecord(parameters) || !isRecord(parameters.properties)) return ''
  const required = new Set(
    Array.isArray(parameters.required)
      ? parameters.required.filter(name => typeof name === 'string')
      : [],
  )
  return Object.entries(parameters.properties)
    .map(([name, property]) => `${name}${required.has(name) ? '' : '?'}: ${schemaType(property)}`)
    .join(', ')
}

/** `@<name>@<fingerprint>`; parse the canonical `full:<name>@<fingerprint>` id. */
function definitionMarkerOf(definition: unknown): string | undefined {
  if (typeof definition !== 'string') return undefined
  const parsed = /^(?:full|repeat):(.+)@([0-9a-f]+)$/u.exec(definition)
  return parsed === null ? undefined : `@${parsed[1]}@${parsed[2]}`
}

function renderMatch(match: unknown, options: { full: boolean }): string[] | undefined {
  if (!isRecord(match)) return undefined
  const name = text(match.name)
  if (name === undefined) return undefined
  const loaded = match.loaded === 'repeat'
  const signature = loaded ? name : `${name}(${parameterList(match.parameters)})`
  const description = oneLine(match.description)
  const head = `${signature}${description === undefined ? '' : ` — ${description}`}`
  const lines = [loaded ? `${head}  (signature already in history)` : head]
  const guidance = oneLine(match.guidance, GUIDANCE_LIMIT)
  if (guidance !== undefined) lines.push(`  ${guidance}`)
  if (!loaded) {
    const marker = definitionMarkerOf(match.definition)
    if (marker !== undefined) lines[0] = `${lines[0]} ${marker}`
    if (options.full || schemaRequired(match.parameters)) {
      const schema = JSON.stringify(match.parameters)
      if (schema !== undefined) lines.push(`  schema: ${schema}`)
    }
  }
  return lines
}

function renderFamily(family: unknown, repeats: ReadonlySet<string>): string | undefined {
  if (!isRecord(family)) return undefined
  const id = text(family.id)
  if (id === undefined || !Array.isArray(family.tools)) return undefined
  const members = family.tools.flatMap(member => {
    if (!isRecord(member)) return []
    const name = text(member.name)
    if (name === undefined) return []
    if (repeats.has(name)) return `${name}!`
    if (member.contract === 'schema') return `${name}*`
    if (member.contract === 'skill') return `${name}~`
    return name
  })
  return `family ${id}: ${members.join(', ')}`
}

function renderStatus(value: Record<string, unknown>): string {
  const groups = Array.isArray(value.groups) ? value.groups.filter(isRecord) : []
  const total = groups.reduce((sum, group) => sum + (Array.isArray(group.tools) ? group.tools.length : 0), 0)
  const lines = [`catalog: ${String(total)} tools in ${String(groups.length)} families`]
  for (const group of groups) {
    const id = text(group.id) ?? 'unknown'
    const description = oneLine(group.description, GROUP_DESCRIPTION_LIMIT)
    const members = Array.isArray(group.tools) ? group.tools.filter(name => typeof name === 'string') : []
    lines.push(`${id}${description === undefined ? '' : ` — ${description}`}`)
    if (members.length > 0) lines.push(`  ${members.join(', ')}`)
  }
  return lines.join('\n')
}

function renderBudget(value: Record<string, unknown>, lines: string[]): void {
  const budget = value.budget
  if (!isRecord(budget) || budget.exceeded !== true) return
  if (budget.singleDefinitionExceedsBudget === true) {
    lines.push('(the top match exceeds the result budget; narrow the query)')
  }
  if (typeof budget.omitted === 'number' && budget.omitted > 0) {
    lines.push(`(${String(budget.omitted)} definition(s) omitted by the result budget; narrow the query)`)
  }
}

/**
 * Render one search result for the model: signatures, flattened descriptions,
 * family members, and — when the signature would be misleading — the
 * canonical parameter schema. Bookkeeping fields stay in the value.
 * @param value - the canonical search result value.
 * @param options - `full` forces the canonical schema for every match.
 * @returns plain text, one tool per group of lines.
 */
export function renderSearchText(value: unknown, options: { full?: boolean } = {}): string {
  if (!isRecord(value)) return JSON.stringify(value)
  if (value.action === 'status') return renderStatus(value)
  const matches = Array.isArray(value.matches) ? value.matches : []
  const lines: string[] = []
  const repeats = new Set<string>()
  for (const match of matches) {
    const rendered = renderMatch(match, { full: options.full === true })
    if (rendered === undefined) continue
    lines.push(...rendered)
    if (isRecord(match) && match.loaded === 'repeat' && typeof match.name === 'string') repeats.add(match.name)
  }
  const families = Array.isArray(value.families) ? value.families : []
  const renderedFamilies = families.flatMap(family => {
    const rendered = renderFamily(family, repeats)
    return rendered === undefined ? [] : [rendered]
  })
  if (renderedFamilies.length > 0) {
    if (lines.length > 0) lines.push('')
    lines.push(...renderedFamilies)
    lines.push('(* = schema here; ! = signature only; ~ = Skill contract; others name-only)')
  }
  renderBudget(value, lines)
  if (matches.length === 0) {
    const query = text(value.query)
    lines.push(query === undefined
      ? 'No deferred tool matched. Do not invent a call; search a more specific capability query.'
      : `No deferred tool matched "${query}". Do not invent a call; search a more specific capability query.`)
  }
  return lines.length === 0 ? 'No deferred tool matched.' : lines.join('\n')
}

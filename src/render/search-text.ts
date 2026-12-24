/**
 * Model-facing rendering for search results. The canonical value stays JSON
 * for programs and resume; the model gets plain text because JSON Schema
 * boilerplate dominates the cost of a multi-match result. Parameter structure
 * is always rendered; descriptions are opt-in. Nested parameters are flattened
 * to path lines so a schema never needs a JSON envelope.
 */

import { isRecord, oneLine, text } from './format.js'

const GUIDANCE_LIMIT = 120
const PARAM_DESCRIPTION_LIMIT = 240

const SKIPPED_CONSTRAINT_KEYS = new Set([
  'type',
  'description',
  'properties',
  'required',
  'items',
  'enum',
  'const',
  'anyOf',
  'oneOf',
  'allOf',
  'additionalProperties',
  'patternProperties',
  '$schema',
  '$id',
  'title',
  'examples',
  'definitions',
  '$defs',
])

interface SchemaRow {
  readonly path: string
  readonly schema: Record<string, unknown>
  readonly required: boolean
  readonly topLevel: boolean
  hasChildren: boolean
}

function schemaType(property: unknown): string {
  if (!isRecord(property)) return 'any'
  if (Array.isArray(property.enum)) return property.enum.map(value => JSON.stringify(value)).join(' | ')
  if (Object.hasOwn(property, 'const')) return JSON.stringify(property.const)
  if (Array.isArray(property.oneOf)) return property.oneOf.map(schemaType).join(' | ')
  if (Array.isArray(property.anyOf)) return property.anyOf.map(schemaType).join(' | ')
  if (Array.isArray(property.allOf)) return property.allOf.map(schemaType).join(' & ')
  const type = property.type
  if (Array.isArray(type)) return type.filter(item => typeof item === 'string').join(' | ')
  if (type === 'array' && isRecord(property.items)) return `array<${schemaType(property.items)}>`
  if (type === 'object' && isRecord(property.additionalProperties) && !isRecord(property.properties)) {
    return `object<string, ${schemaType(property.additionalProperties)}>`
  }
  if (typeof type === 'string') return type
  if (isRecord(property.properties) || property.additionalProperties !== undefined) return 'object'
  return 'any'
}

/** `name?: type` list; `?` marks optional, enums render as `"a" | "b"`. */
function parameterList(parameters: unknown): string {
  if (!isRecord(parameters) || !isRecord(parameters.properties)) return ''
  const required = requiredNames(parameters)
  return Object.entries(parameters.properties)
    .map(([name, property]) => `${name}${required.has(name) ? '' : '?'}: ${schemaType(property)}`)
    .join(', ')
}

function requiredNames(schema: Record<string, unknown>): ReadonlySet<string> {
  return new Set(
    Array.isArray(schema.required)
      ? schema.required.filter(name => typeof name === 'string')
      : [],
  )
}

function constraintSuffix(schema: Record<string, unknown>): string {
  const parts: string[] = []
  for (const [key, value] of Object.entries(schema)) {
    if (SKIPPED_CONSTRAINT_KEYS.has(key) || value === undefined) continue
    const encoded = JSON.stringify(value)
    if (encoded === undefined) continue
    parts.push(`${key}: ${encoded}`)
  }
  return parts.length === 0 ? '' : ` [${parts.join('; ')}]`
}

function appendAdditional(
  rows: SchemaRow[],
  schema: Record<string, unknown>,
  prefix: string,
  topLevel: boolean,
): void {
  const additional = schema.additionalProperties
  if (additional === true) {
    rows.push({ path: `${prefix}[*]`, schema: {}, required: true, topLevel, hasChildren: false })
    return
  }
  if (isRecord(additional)) {
    appendProperty(rows, additional, `${prefix}[*]`, true, topLevel)
  }
}

function appendProperty(
  rows: SchemaRow[],
  schema: unknown,
  path: string,
  required: boolean,
  topLevel: boolean,
): void {
  const normalized: Record<string, unknown> = isRecord(schema)
    ? schema
    : schema === false ? { type: 'never' } : {}
  const row: SchemaRow = { path, schema: normalized, required, topLevel, hasChildren: false }
  rows.push(row)
  const before = rows.length
  if (isRecord(normalized.properties)) {
    const childrenRequired = requiredNames(normalized)
    for (const [name, child] of Object.entries(normalized.properties)) {
      appendProperty(rows, child, `${path}.${name}`, childrenRequired.has(name), false)
    }
  }
  if (normalized.type === 'array' && isRecord(normalized.items)) {
    const items = normalized.items
    const hasDescription = typeof items.description === 'string'
    const nested = isRecord(items.properties)
      || isRecord(items.additionalProperties)
      || (items.type === 'array' && isRecord(items.items))
      || Array.isArray(items.oneOf)
      || Array.isArray(items.anyOf)
      || Array.isArray(items.allOf)
      || constraintSuffix(items) !== ''
    if (nested || hasDescription) {
      appendProperty(rows, items, `${path}[]`, true, false)
    }
  }
  appendAdditional(rows, normalized, path, false)
  row.hasChildren = rows.length > before
}

function schemaRows(parameters: unknown): SchemaRow[] {
  const rows: SchemaRow[] = []
  if (!isRecord(parameters)) return rows
  const required = requiredNames(parameters)
  if (isRecord(parameters.properties)) {
    for (const [name, property] of Object.entries(parameters.properties)) {
      appendProperty(rows, property, name, required.has(name), true)
    }
  }
  appendAdditional(rows, parameters, '', false)
  return rows
}

function shouldRenderRow(row: SchemaRow, descriptions: boolean): boolean {
  if (descriptions) return true
  if (!row.topLevel) return true
  return constraintSuffix(row.schema) !== ''
}

function renderParameterRows(parameters: unknown, descriptions: boolean): string[] {
  const rows = schemaRows(parameters).filter(row => shouldRenderRow(row, descriptions))
  return rows.map(row => {
    const marker = row.required ? '' : '?'
    const description = descriptions
      ? oneLine(row.schema.description, PARAM_DESCRIPTION_LIMIT)
      : undefined
    return `  ${row.path}${marker}: ${schemaType(row.schema)}${constraintSuffix(row.schema)}${description === undefined ? '' : ` — ${description}`}`
  })
}

function renderMatch(match: unknown, options: { parameterDescriptions: boolean }): string[] | undefined {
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
  if (!loaded) lines.push(...renderParameterRows(match.parameters, options.parameterDescriptions))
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
 * Render one search result for the model: signatures, nested parameter paths,
 * optional parameter descriptions, optional family members, and budget
 * notices. Bookkeeping fields stay in the value.
 * @param value - the canonical search result value.
 * @param options - `parameterDescriptions` includes parameter prose; `family`
 * includes family members and their marker legend.
 * @returns plain text, one tool per group of lines.
 */
export function renderSearchText(
  value: unknown,
  options: { parameterDescriptions?: boolean; family?: boolean; dispatchToolName?: string } = {},
): string {
  if (!isRecord(value)) return JSON.stringify(value)
  const dispatchToolName = options.dispatchToolName ?? 'tool_dispatch'
  const matches = Array.isArray(value.matches) ? value.matches : []
  const lines: string[] = []
  const repeats = new Set<string>()
  for (const match of matches) {
    const rendered = renderMatch(match, { parameterDescriptions: options.parameterDescriptions === true })
    if (rendered === undefined) continue
    lines.push(...rendered)
    if (isRecord(match) && match.loaded === 'repeat' && typeof match.name === 'string') repeats.add(match.name)
  }
  const families = options.family === true && Array.isArray(value.families) ? value.families : []
  const renderedFamilies = families.flatMap(family => {
    const rendered = renderFamily(family, repeats)
    return rendered === undefined ? [] : [rendered]
  })
  if (renderedFamilies.length > 0) {
    if (lines.length > 0) lines.push('')
    lines.push(...renderedFamilies)
    lines.push(Array.isArray(value.directCallableTools)
      ? `(* = schema in this result; ! = already in history; ~ = Skill contract; unmarked = definition not loaded — search the exact name to load it, or dispatch it with ${dispatchToolName})`
      : '(* = schema in this result; ! = already in history; ~ = Skill contract; unmarked = dispatchable, definition not in this result — search the exact name)')
  }
  renderBudget(value, lines)
  if (matches.length === 0) {
    const query = text(value.query)
    lines.push(query === undefined
      ? 'No deferred tool matched. Do not invent a call; retry with task-oriented capability words.'
      : `No deferred tool matched "${query}". If that was an exact tool name, it is not in the catalog; otherwise retry with task-oriented capability words. Do not invent a call.`)
  }
  return lines.length === 0 ? 'No deferred tool matched.' : lines.join('\n')
}

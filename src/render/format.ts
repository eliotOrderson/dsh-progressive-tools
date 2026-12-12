/**
 * Rendering primitives shared by model-facing text: record checks, safe
 * truncation, and sentence-aware one-lining.
 */

const DESCRIPTION_LIMIT = 140

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function text(value: unknown): string | undefined {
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
export function oneLine(value: unknown, limit = DESCRIPTION_LIMIT): string | undefined {
  const source = text(value)
  if (source === undefined) return undefined
  const flat = source.replace(/\s+/gu, ' ').trim()
  if (flat.length <= limit) return flat
  const boundary = sentenceEnd(flat)
  return truncateChars(boundary > 0 ? flat.slice(0, boundary + 1) : flat, limit)
}

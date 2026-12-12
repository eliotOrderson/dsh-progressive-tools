import { DEFAULT_QUERY_ALIASES } from '../config/defaults.js'

const WORD_PATTERN = /[\p{L}\p{N}]+/gu

export function normalize(value: string): string {
  return value
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .toLocaleLowerCase('en-US')
    .match(WORD_PATTERN)
    ?.join(' ') ?? ''
}

const CJK_RUN_PATTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu

/**
 * CJK text has no space-delimited word boundaries, so whole-phrase tokens
 * would never overlap between queries and definitions. Character bigrams give
 * both sides comparable terms without a segmentation dictionary.
 */
export function tokens(value: string): string[] {
  const normalized = normalize(value)
  if (normalized === '') return []
  const result: string[] = []
  for (const token of normalized.split(' ')) {
    result.push(token)
    for (const run of token.match(CJK_RUN_PATTERN) ?? []) {
      for (let index = 0; index + 1 < run.length; index += 1) {
        const bigram = run.slice(index, index + 2)
        if (bigram !== token) result.push(bigram)
      }
    }
  }
  return result
}

const QUERY_STOPWORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'for', 'with', 'and', 'or', 'is', 'are',
  'do', 'does', 'my', 'me', 'i', 'it', 'this', 'that', 'at', 'by', 'from', 'into',
  'onto', 'as', 'be', 'can', 'should', 'need', 'want', 'please', 'some',
  'how', 'what', 'which', 'where', 'when', 'why', 'who', 'whom', 'whose',
  'you', 'your', 'yours', 'we', 'our', 'ours', 'us',
  'they', 'them', 'their', 'theirs', 'he', 'him', 'his', 'she', 'her', 'hers',
])

export function queryTerms(query: string): string[] {
  return [...new Set(tokens(query))].filter(token => !QUERY_STOPWORDS.has(token))
}

const CJK_PATTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

export function aliasTerms(normalizedQuery: string): string[] {
  const expanded: string[] = []
  const padded = ` ${normalizedQuery} `
  for (const [phrase, words] of Object.entries(DEFAULT_QUERY_ALIASES)) {
    // CJK has no word boundaries, so those keys stay substring matches; ASCII
    // keys must match a whole word to keep "call" out of "recall".
    const matched = CJK_PATTERN.test(phrase)
      ? normalizedQuery.includes(phrase)
      : padded.includes(` ${phrase} `)
    if (matched) expanded.push(...tokens(words))
  }
  return expanded
}

export function matchesLabel(normalizedQuery: string, label: string): boolean {
  if (label === '') return false
  const padded = ` ${normalizedQuery} `
  if (padded.includes(` ${label} `)) return true
  // Appending the suffix to the whole label also pluralises its last word,
  // so "web page" keeps matching "web pages".
  return padded.includes(` ${label}s `) || padded.includes(` ${label}es `)
}

/**
 * Queries that look like `family_member` or `plugin.tool` are treated as
 * exact-name lookups. Capability phrases keep spaces and stay in lexical
 * ranking.
 */
const IDENTIFIER_QUERY = /^[A-Za-z][A-Za-z0-9]*(?:[_.-][A-Za-z0-9]+)+$/

export function isExactNameQuery(query: string): boolean {
  return IDENTIFIER_QUERY.test(query.trim())
}

export const NAME_HIT_QUERIES: ReadonlySet<string> = new Set(['us', 'it', 'me'])
const CAMEL_QUERY = /[a-z][A-Z]/

export function cleanQuery(query: string): string {
  return query.trim()
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/[^\p{L}\p{N}]+$/u, '')
}

export function allowsNameLookup(query: string, normalizedQuery: string): boolean {
  const cleaned = cleanQuery(query)
  const squashed = cleaned.replace(/[^\p{L}\p{N}\s]+/gu, '_')
  if (isExactNameQuery(cleaned) || isExactNameQuery(squashed) || CAMEL_QUERY.test(cleaned)) return true
  // Uppercase abbreviations name tools; their lowercase forms are pronouns.
  return NAME_HIT_QUERIES.has(normalizedQuery)
    && cleaned.length > 1
    && cleaned === cleaned.toUpperCase()
    && /[A-Z]/.test(cleaned)
}

import { describe, expect, it } from 'vitest'
import { matchesToolName, samePatterns, wildcard } from '../src/shared/patterns.js'
import { nextSurface, surfaceNames } from '../src/shared/surface.js'
import { classifyTools } from '../src/shared/classify.js'

describe('shared patterns', () => {
  it('matches wildcards case-insensitively and escapes regex punctuation', () => {
    expect(matchesToolName('Web_Search', ['web_*'])).toBe(true)
    expect(matchesToolName('web.search', ['web.search'])).toBe(true)
    expect(matchesToolName('webXsearch', ['web.search'])).toBe(false)
    expect(wildcard('a+b').test('a+b')).toBe(true)
  })

  it('compares patterns by order and value', () => {
    expect(samePatterns(['read', 'bash'], ['read', 'bash'])).toBe(true)
    expect(samePatterns(['read', 'bash'], ['bash', 'read'])).toBe(false)
  })
})

describe('shared surface', () => {
  const tools = [
    { name: 'tool_search', fixed: true },
    { name: 'read', fixed: false },
    { name: 'bash', fixed: false },
    { name: 'run_code', fixed: false, autoloadable: false },
  ]

  it('selects fixed and matching tools while excluding disabled names', () => {
    expect([...surfaceNames(tools, ['read'], false, new Set(['bash']))].sort())
      .toEqual(['read', 'tool_search'])
    expect([...surfaceNames(tools, [], false, new Set())].sort()).toEqual(['tool_search'])
  })

  it('adds autoloadable tools but never the PTC transport', () => {
    expect([...surfaceNames(tools, [], true, new Set(['bash']))].sort())
      .toEqual(['read', 'tool_search'])
    expect([...surfaceNames(tools, [], true, new Set())].sort())
      .toEqual(['bash', 'read', 'tool_search'])
  })

  it('rewrites a wildcard once it would cover a disabled tool', () => {
    const change = nextSurface(tools, ['*'], new Set(), false, 'bash', 'disabled')
    expect(change).toEqual({ visible: ['read', 'run_code'], disabled: ['bash'] })
  })

  it('re-enables a tool without resurrecting disabled names', () => {
    expect(nextSurface(tools, ['read'], new Set(['bash']), false, 'bash', 'enabled'))
      .toEqual({ visible: ['read', 'bash'], disabled: [] })
    expect(nextSurface(tools, ['*'], new Set(['bash']), false, 'bash', 'pending'))
      .toEqual({ visible: ['read', 'run_code'], disabled: [] })
  })

  it('leaves fixed tools and their lists untouched', () => {
    expect(nextSurface(tools, ['read'], new Set(['bash']), false, 'tool_search', 'disabled'))
      .toEqual({ visible: ['read'], disabled: ['bash'] })
  })
})

describe('shared classification', () => {
  it('groups built-ins by function and plugins by family', () => {
    const result = classifyTools([
      'read',
      'web_search',
      'web_crawl',
      'ide_lsp',
      'acme_deploy',
      'get_user_detail',
      'mystery',
    ])
    expect(result.groups.map(group => group.id)).toEqual([
      'builtin:files',
      'builtin:web',
      'plugin:acme',
      'plugin:get_user',
      'plugin:ide',
      'plugin:web-search-extend',
      'plugin:other',
    ])
    expect(result.groups.find(group => group.id === 'builtin:files')?.labelKey).toBe('groupFiles')
    expect(result.groupOf.get('web_search')).toBe('builtin:web')
    expect(result.groupOf.get('web_crawl')).toBe('plugin:web-search-extend')
    expect(result.groupOf.get('mystery')).toBe('plugin:other')
  })

  it('prefers exact built-in names over plugin prefixes', () => {
    const result = classifyTools(['web_search', 'web_fetch', 'web_crawl'])
    expect(result.groupOf.get('web_search')).toBe('builtin:web')
    expect(result.groupOf.get('web_fetch')).toBe('builtin:web')
    expect(result.groupOf.get('web_crawl')).toBe('plugin:web-search-extend')
  })
})

import { describe, expect, it } from 'vitest'
import {
  buildCatalog,
  estimateSchemaTokens,
  matchingToolNames,
  searchCatalog,
  searchTools,
} from '../src/catalog/index.js'
import { DEFAULT_GROUPS } from '../src/config/defaults.js'
import { capabilitySummary } from '../src/runtime/prompt.js'
import type { ToolSchemaView } from '../src/types/index.js'

function schema(name: string, description: string): ToolSchemaView {
  return {
    name,
    description,
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
    },
  }
}

describe('tool catalog', () => {
  const schemas = [
    schema('browser_open', 'Open a web page'),
    schema('browser_click', 'Click a page element'),
    schema('db_query', 'Run a SQL query'),
    schema('db_tables', 'List database tables'),
    schema('standalone', 'Perform a unique operation'),
  ]
  const groups = [
    {
      id: 'browser',
      description: 'Browser navigation and interaction',
      aliases: ['web page', '浏览器'],
      include: ['browser_*'],
    },
    {
      id: 'database',
      description: 'Database queries and inspection',
      aliases: ['sql', '数据库'],
      include: ['db_*'],
    },
  ]

  it('assigns configured groups first and creates a singleton fallback', () => {
    const catalog = buildCatalog(schemas, groups, 4)

    expect([...catalog.groups.keys()]).toEqual(['browser', 'database', 'standalone'])
    expect(catalog.groups.get('browser')?.tools.map(tool => tool.name)).toEqual([
      'browser_open',
      'browser_click',
    ])
    expect(catalog.toolToGroup.get('standalone')).toBe('standalone')
    expect(catalog.totalEstimatedTokens).toBeGreaterThan(0)
  })

  it('ranks exact family and multilingual aliases ahead of description-only matches', () => {
    const catalog = buildCatalog(schemas, groups, 4)

    expect(searchCatalog(catalog, 'browser', 3)[0]?.group).toBe('browser')
    expect(searchCatalog(catalog, 'SQL', 3)[0]?.group).toBe('database')
    expect(searchCatalog(catalog, '数据库', 3)[0]?.group).toBe('database')
    expect(searchCatalog(catalog, '帮我检查数据库里的记录', 3)[0]?.group).toBe('database')
  })

  it('returns exact definitions and searches nested parameter descriptions', () => {
    const candidates: ToolSchemaView[] = [{
      name: 'records_lookup',
      description: 'Read stored objects',
      parameters: {
        type: 'object',
        properties: {
          customer_id: {
            type: 'string',
            description: 'Unique account holder identifier',
          },
        },
      },
    }, schema('unrelated', 'Perform another task')]
    const catalog = buildCatalog(candidates, [], 4)
    const matches = searchTools(catalog, 'account holder', 5)

    expect(matches[0]?.name).toBe('records_lookup')
    expect(matches[0]?.parameters).toEqual(candidates[0]?.parameters)
  })

  it('matches CJK queries against definitions through bigram tokens', () => {
    const candidates: ToolSchemaView[] = [
      schema('report_export', '生成数据报表并导出文件'),
      schema('unrelated', 'Perform another task'),
    ]
    const catalog = buildCatalog(candidates, [], 4)

    expect(searchTools(catalog, '报表数据', 5)[0]?.name).toBe('report_export')
    expect(searchTools(catalog, '导出报表', 5)[0]?.name).toBe('report_export')
  })

  it('uses multilingual family aliases for exact-tool search', () => {
    const catalog = buildCatalog(schemas, groups, 4)

    expect(searchTools(catalog, '帮我操作浏览器页面', 2).map(match => match.name))
      .toEqual(['browser_open', 'browser_click'])
  })

  it('excludes eager tools from the managed catalog', () => {
    const catalog = buildCatalog(schemas, groups, 4, new Set(['standalone']))

    expect(catalog.tools.has('standalone')).toBe(false)
    expect(catalog.groups.has('standalone')).toBe(false)
  })

  it('honors exclusions, wildcard matching, and empty searches', () => {
    const catalog = buildCatalog(schemas, [{
      id: 'browser',
      include: ['browser_*'],
      exclude: ['browser_click'],
    }], 4)

    expect(catalog.groups.get('browser')?.tools.map(tool => tool.name)).toEqual(['browser_open'])
    expect(matchingToolNames(catalog, ['db_*'])).toEqual(['db_query', 'db_tables'])
    expect(searchCatalog(catalog, 'capability-that-does-not-exist', 3)).toEqual([])
  })

  it('groups repeated unmatched prefixes and avoids configured ID collisions', () => {
    const catalog = buildCatalog(schemas, [{ id: 'db', include: ['standalone'] }], 4)

    expect(catalog.groups.has('db')).toBe(true)
    expect(catalog.groups.has('auto:db')).toBe(true)
    expect(catalog.groups.get('auto:db')?.tools).toHaveLength(2)
  })

  it('never merges unrelated tools on generic verb prefixes', () => {
    const catalog = buildCatalog([
      schema('get_goal', 'Read the current goal'),
      schema('get_image_generation_task', 'Read an image generation task'),
      schema('list_jobs', 'List background jobs'),
      schema('list_connections', 'List database connections'),
    ], [], 4)

    expect(catalog.groups.has('get')).toBe(false)
    expect(catalog.groups.has('list')).toBe(false)
    expect(catalog.toolToGroup.get('get_goal')).toBe('get_goal')
    expect(catalog.toolToGroup.get('get_image_generation_task')).toBe('get_image_generation_task')
  })

  it('assigns image generation task helpers to the built-in image family', () => {
    const catalog = buildCatalog([
      schema('generate_image', 'Generate an image'),
      schema('edit_image', 'Edit an image'),
      schema('get_image_generation_task', 'Read an image generation task'),
      schema('cancel_image_generation_task', 'Cancel an image generation task'),
      schema('get_goal', 'Read the current goal'),
    ], DEFAULT_GROUPS, 4)

    const family = catalog.groups.get('image-generation')?.tools.map(tool => tool.name).sort()
    expect(family).toEqual([
      'cancel_image_generation_task',
      'edit_image',
      'generate_image',
      'get_image_generation_task',
    ])
    expect(catalog.toolToGroup.get('get_goal')).toBe('get_goal')
  })

  it('does not fill unrelated definitions for an unmatched exact name', () => {
    const catalog = buildCatalog(schemas, groups, 4)

    expect(searchTools(catalog, 'definitely_not_a_real_tool_xyz', 5)).toEqual([])
    expect(searchCatalog(catalog, 'definitely_not_a_real_tool_xyz', 5)).toEqual([])
    expect(searchTools(catalog, 'db_query', 1)[0]?.name).toBe('db_query')
    expect(searchTools(catalog, 'db_query', 5)).toHaveLength(1)
    expect(searchTools(catalog, 'browser navigation', 2).map(match => match.name))
      .toEqual(['browser_open', 'browser_click'])
  })

  it('returns every family member name alongside each exact match', () => {
    const catalog = buildCatalog(schemas, groups, 4)
    const matches = searchTools(catalog, 'browser', 1)

    expect(matches).toHaveLength(1)
    expect([...matches[0]?.groupTools ?? []].sort()).toEqual(['browser_click', 'browser_open'])

    const singleton = searchTools(catalog, 'unique operation', 5)
      .find(match => match.name === 'standalone')
    expect(singleton?.groupTools).toEqual(['standalone'])
  })

  it('keeps exact-name ranking on a large catalog', () => {
    const many = Array.from({ length: 200 }, (_item, index) => schema(`tool_${index}`, `helper ${index}`))
    const catalog = buildCatalog([...many, schema('db_query', 'Run a SQL query')], groups, 4)
    expect(searchTools(catalog, 'db_query', 5).map(match => match.name)).toEqual(['db_query'])
    expect(searchTools(catalog, 'database', 2)[0]?.name.startsWith('db_')).toBe(true)
  })

  it('uses the configured character ratio for deterministic estimates', () => {
    const candidate = schema('echo', 'Echo a value')

    expect(estimateSchemaTokens(candidate, 2)).toBeGreaterThan(estimateSchemaTokens(candidate, 8))
    expect(estimateSchemaTokens(candidate, 4)).toBe(Math.ceil(JSON.stringify(candidate).length / 4))
  })

  it('drops stopword-only queries instead of filling results', () => {
    const catalog = buildCatalog([schema('docs_about', 'About page for the project')], [], 4)

    expect(searchTools(catalog, 'the a to of and', 2)).toEqual([])
  })

  it('applies English aliases case-insensitively', () => {
    const catalog = buildCatalog([
      schema('calendar_event_create', 'Create a calendar event with attendees'),
      schema('calendar_events_list', 'List upcoming events on the calendar'),
    ], [], 4)

    const lower = searchTools(catalog, 'schedule a call', 2).map(match => match.name)
    const upper = searchTools(catalog, 'Schedule a Call', 2).map(match => match.name)

    expect(upper).toEqual(lower)
    expect(lower).toContain('calendar_event_create')
  })

  it('matches ASCII aliases on word boundaries only', () => {
    const catalog = buildCatalog([
      schema('calendar_event_create', 'Create a calendar event with attendees'),
      schema('mail_thread', 'Read the last message in an email thread'),
    ], [], 4)
    const names = searchTools(catalog, 'recall the last message', 2).map(match => match.name)

    expect(names).toContain('mail_thread')
    expect(names).not.toContain('calendar_event_create')
  })

  it('keeps noun uses of about', () => {
    const catalog = buildCatalog([schema('docs_about', 'About page for the project')], [], 4)

    expect(searchTools(catalog, 'about', 2)[0]?.name).toBe('docs_about')
  })

  it('maps Chinese phrases to English tool vocabulary', () => {
    const catalog = buildCatalog([schema('browser_take_screenshot', 'Take a screenshot of the page')], [], 4)

    expect(searchTools(catalog, '截个屏', 2)[0]?.name).toBe('browser_take_screenshot')
  })

  it('keeps plural family queries matching a single-word label', () => {
    const catalog = buildCatalog([
      schema('browser_open', 'Open a web page'),
      schema('browser_click', 'Click a page element'),
    ], [{
      id: 'browser',
      description: 'Browser navigation',
      aliases: ['browser'],
      include: ['browser_*'],
    }], 4)
    const names = searchTools(catalog, 'browsers', 2).map(match => match.name).sort()

    expect(names).toEqual(['browser_click', 'browser_open'])
  })

  it('counts alias-expanded terms when scoring', () => {
    const schedule = buildCatalog([
      schema('schedule_create', 'Create a scheduled job'),
      schema('calendar_event_create', 'Create a calendar event'),
      schema('calendar_event_list', 'List calendar events'),
      schema('unrelated', 'Perform another task'),
    ], [], 4)
    const screenshot = buildCatalog([
      schema('browser_capture', 'Take a screenshot of the page'),
      schema('image_transform', 'Transform an image'),
      schema('image_resize', 'Resize an image'),
    ], [], 4)

    expect(searchTools(schedule, 'schedule', 2)[0]?.name).toBe('schedule_create')
    expect(searchTools(screenshot, 'screenshot', 2)[0]?.name).toBe('browser_capture')
  })

  it('does not match single-character CJK aliases inside unrelated words', () => {
    const catalog = buildCatalog([schema('wait_for_job', 'Wait for a background job')], [], 4)

    expect(searchTools(catalog, '等级', 2)).toEqual([])
  })

  it('matches multiword plural family labels', () => {
    const catalog = buildCatalog([
      schema('browser_open', 'Open the main view'),
      schema('web_cache_purge', 'Purge web caches'),
    ], [{
      id: 'browser',
      description: 'Browser navigation',
      aliases: ['web page'],
      include: ['browser_*'],
    }], 4)

    expect(searchTools(catalog, 'web pages', 2)[0]?.name).toBe('browser_open')
  })

  it('keeps exact-name search working for stopword-only names', () => {
    const catalog = buildCatalog([
      schema('do_it', 'Run the workflow'),
      schema('do', 'Perform the action'),
      schema('other', 'Perform another task'),
    ], [], 4)

    expect(searchTools(catalog, 'do_it', 2).map(match => match.name)).toEqual(['do_it'])
    expect(searchTools(catalog, 'do', 2).map(match => match.name)).toEqual(['do'])
  })

  it('drops interrogative and pronoun-only queries', () => {
    const catalog = buildCatalog([schema('docs_help', 'What you can do with this tool')], [], 4)

    expect(searchTools(catalog, 'what can you do', 2)).toEqual([])
    expect(searchTools(catalog, 'how are you', 2)).toEqual([])
  })

  it('keeps identifier name hits for function-word-only queries', () => {
    const catalog = buildCatalog([
      schema('how_to_guide', 'Step-by-step guide'),
      schema('do_it_now', 'Run the workflow immediately'),
      schema('unrelated', 'Perform another task'),
    ], [], 4)

    expect(searchTools(catalog, 'how_to', 2)[0]?.name).toBe('how_to_guide')
    expect(searchTools(catalog, 'do_it', 2)[0]?.name).toBe('do_it_now')
  })

  it('keeps abbreviations that look like pronouns', () => {
    const catalog = buildCatalog([
      schema('us_map', 'Render a US map'),
      schema('us_states', 'List US states'),
      schema('support_contact', 'Contact us for help'),
    ], [], 4)

    expect(searchTools(catalog, 'US', 4).map(match => match.name).sort())
      .toEqual(['us_map', 'us_states'])
  })

  it('does not return tools for single function words', () => {
    const catalog = buildCatalog([
      schema('theme_apply', 'Apply a theme'),
      schema('window_resize', 'Resize the window'),
      schema('button_click', 'Click a button'),
      schema('calendar_event_create', 'Create a calendar event'),
      schema('docs_help', 'Help and examples'),
    ], [], 4)

    for (const query of ['a', 'do', 'to', 'the', 'i', 'in', 'on', 'at', 'or', 'me', 'he']) {
      expect(searchTools(catalog, query, 2)).toEqual([])
    }
  })

  it('prefers prefix name hits over mid-word substrings', () => {
    const catalog = buildCatalog([
      schema('undo_it', 'Undo the last action'),
      schema('do_it_now', 'Run the workflow immediately'),
    ], [], 4)

    expect(searchTools(catalog, 'do_it', 2).map(match => match.name)).toEqual(['do_it_now'])
  })

  it('keeps uppercase abbreviations and camelCase identifiers reachable', () => {
    const upper = buildCatalog([schema('it_support', 'Provide IT support')], [], 4)
    const camel = buildCatalog([
      schema('do_it_now', 'Run the workflow immediately'),
      schema('how_to_guide', 'Step-by-step guide'),
    ], [], 4)

    expect(searchTools(upper, 'IT', 2)[0]?.name).toBe('it_support')
    expect(searchTools(camel, 'doIt', 2)[0]?.name).toBe('do_it_now')
    expect(searchTools(camel, 'howTo', 2)[0]?.name).toBe('how_to_guide')
    expect(searchTools(upper, 'IT?', 2)[0]?.name).toBe('it_support')
    expect(searchTools(camel, 'do_it?', 2)[0]?.name).toBe('do_it_now')
    expect(searchTools(buildCatalog([schema('a_tool', 'Alpha tool')], [], 4), 'A.', 2)).toEqual([])
  })

  it('orders name hits independently of registration order', () => {
    const forward = buildCatalog([
      schema('do_it_b', 'Run the workflow immediately'),
      schema('do_it_a', 'Run the workflow immediately'),
    ], [], 4)
    const reverse = buildCatalog([
      schema('do_it_a', 'Run the workflow immediately'),
      schema('do_it_b', 'Run the workflow immediately'),
    ], [], 4)

    expect(searchTools(forward, 'do_it', 2).map(match => match.name)).toEqual(['do_it_a', 'do_it_b'])
    expect(searchTools(reverse, 'do_it', 2).map(match => match.name)).toEqual(['do_it_a', 'do_it_b'])
  })

  it('treats internal separators as identifier punctuation', () => {
    const catalog = buildCatalog([
      schema('do_it_now', 'Run the workflow immediately'),
      schema('how_to_guide', 'Step-by-step guide'),
    ], [], 4)

    for (const query of ['do?it', 'do/it', 'do,it', 'do_it?', 'how?to']) {
      expect(searchTools(catalog, query, 2)[0]?.name).toBe(
        query.startsWith('how') ? 'how_to_guide' : 'do_it_now',
      )
    }
  })

  it('resolves the uppercase US abbreviation', () => {
    const us = buildCatalog([
      schema('us_map', 'Render a US map'),
      schema('us_states', 'List US states'),
    ], [], 4)

    expect(searchTools(us, 'US', 4).map(match => match.name).sort())
      .toEqual(['us_map', 'us_states'])
    for (const query of ['us', 'Us', 'uS', 'U.S.', 'u_s', 'u-s']) {
      expect(searchTools(us, query, 4)).toEqual([])
    }
  })

  it('resolves the uppercase US abbreviation in family search', () => {
    const auto = buildCatalog([
      schema('us_map', 'Render a US map'),
      schema('us_states', 'List US states'),
    ], [], 4)

    expect(searchCatalog(auto, 'US', 4).map(match => match.group)).toEqual(['us'])
    for (const query of ['us', 'Us', 'uS', 'U.S.', 'u_s']) {
      expect(searchCatalog(auto, query, 4)).toEqual([])
    }
  })

  it('does not match US abbreviations to us substrings', () => {
    const user = buildCatalog([
      schema('user_profile', 'User profile'),
      schema('user_settings', 'User settings'),
    ], [], 4)

    for (const query of ['US', 'us', 'Us', 'uS', 'U.S.']) {
      expect(searchCatalog(user, query, 4)).toEqual([])
    }
  })

  it('does not match base US queries to us substrings', () => {
    const user = buildCatalog([
      schema('user_profile', 'User profile'),
      schema('user_settings', 'User settings'),
    ], [], 4)
    const usage = buildCatalog([
      schema('usage_report', 'Usage report'),
      schema('usage_reset', 'Reset usage'),
    ], [], 4)

    for (const query of ['us', 'US', 'Us']) {
      expect(searchCatalog(user, query, 4)).toEqual([])
      expect(searchCatalog(usage, query, 4)).toEqual([])
    }
  })

  it('finds US tools through content queries in any group', () => {
    const misc = buildCatalog([
      schema('us_map', 'Render a US map'),
      schema('us_states', 'List US states'),
    ], [{ id: 'misc', description: 'Misc', aliases: [], include: ['us_*'] }], 4)

    expect(searchCatalog(misc, 'US map', 4)[0]?.group).toBe('misc')
  })

  it('keeps explicit family names for function-word queries', () => {
    const catalog = buildCatalog([
      schema('theme_apply', 'Apply a theme'),
      schema('us_map', 'Render a US map'),
      schema('us_states', 'List US states'),
    ], [
      { id: 'uS', description: 'Theme group', aliases: [], include: ['theme_*'] },
      { id: 'us', description: 'US group', aliases: [], include: ['us_*'] },
    ], 4)

    expect(searchCatalog(catalog, 'us', 4).map(match => match.group)).toEqual(['us'])
    expect(searchCatalog(catalog, 'US', 4).map(match => match.group)).toEqual(['us'])
  })

  it('resolves literal explicit group names', () => {
    const make = (id: string) => buildCatalog([
      schema('theme_apply', 'Apply a theme'),
      schema('theme_reset', 'Reset the theme'),
    ], [{ id, description: 'Theme group', aliases: [], include: ['theme_*'] }], 4)

    for (const id of ['uS', 'u_s', 'u-s', 'u.s']) {
      expect(searchCatalog(make(id), id, 4)[0]?.group).toBe(id)
    }
  })

  it('sorts family search tool payloads independently of registration order', () => {
    const group = { id: 'theme', description: 'Theme tools', aliases: ['theme'], include: ['theme_*'] }
    const forward = buildCatalog([
      schema('theme_apply', 'Apply a theme'),
      schema('theme_reset', 'Reset the theme'),
    ], [group], 4)
    const reverse = buildCatalog([
      schema('theme_reset', 'Reset the theme'),
      schema('theme_apply', 'Apply a theme'),
    ], [group], 4)

    expect(searchCatalog(forward, 'theme', 4)[0]?.tools).toEqual(['theme_apply', 'theme_reset'])
    expect(searchCatalog(reverse, 'theme', 4)[0]?.tools).toEqual(['theme_apply', 'theme_reset'])
  })

  it('gates automatic families in family search', () => {
    const families = buildCatalog([
      schema('it_support', 'Provide IT support'),
      schema('it_assets', 'List IT assets'),
    ], [], 4)
    const explicit = buildCatalog([
      schema('theme_apply', 'Apply a theme'),
    ], [{ id: 'it', description: 'Theme group', aliases: [], include: ['theme_*'] }], 4)

    expect(searchCatalog(families, 'it', 4)).toEqual([])
    expect(searchCatalog(families, 'IT', 4)[0]?.group).toBe('it')
    expect(searchCatalog(explicit, 'it', 4)[0]?.group).toBe('it')
  })

  it('assigns colliding automatic ids deterministically', () => {
    const configs = [
      { id: 'it', description: 'Theme group', aliases: [], include: ['theme_*'] },
      { id: 'auto:it', description: 'Alpha group', aliases: [], include: ['alpha_*'] },
      { id: 'auto:auto:it', description: 'Beta group', aliases: [], include: ['beta_*'] },
    ]
    const tools = [
      schema('theme_apply', 'Apply a theme'),
      schema('alpha_one', 'Alpha one'),
      schema('beta_one', 'Beta one'),
      schema('it_support', 'IT support'),
      schema('it_assets', 'IT assets'),
      schema('auto:it_one', 'Auto IT one'),
      schema('auto:it_two', 'Auto IT two'),
    ]
    const forward = buildCatalog(tools, configs, 4)
    const reverse = buildCatalog([...tools].reverse(), configs, 4)
    const summary = (catalog: ReturnType<typeof buildCatalog>) => [...catalog.groups.values()]
      .filter(group => group.automatic)
      .map(group => [group.id, group.tools.map(tool => tool.name).sort()] as const)
      .sort((left, right) => left[0].localeCompare(right[0]))

    expect(summary(forward)).toEqual(summary(reverse))
  })

  it('matches literal compact names by their own spelling', () => {
    const both = buildCatalog([
      schema('us', 'Abbreviation tool'),
      schema('u_s', 'Literal tool'),
    ], [], 4)
    const hyphen = buildCatalog([schema('u-s', 'Hyphen tool')], [], 4)
    const camel = buildCatalog([schema('uS', 'Camel tool')], [], 4)

    expect(searchTools(both, 'u_s', 2)[0]?.name).toBe('u_s')
    expect(searchTools(hyphen, 'u-s', 2)[0]?.name).toBe('u-s')
    expect(searchTools(camel, 'uS', 2)[0]?.name).toBe('uS')
  })

  it('keeps explicit auto-prefixed groups', () => {
    const catalog = buildCatalog([
      schema('theme_apply', 'Apply a theme'),
      schema('alpha_one', 'Alpha one'),
      schema('alpha_two', 'Alpha two'),
      schema('it_support', 'IT support'),
      schema('it_assets', 'IT assets'),
    ], [
      { id: 'it', description: 'Theme group', aliases: [], include: ['theme_*'] },
      { id: 'auto:it', description: 'Alpha group', aliases: [], include: ['alpha_*'] },
    ], 4)

    expect([...catalog.groups.keys()]).toContain('auto:it')
    expect([...catalog.groups.keys()]).toContain('auto:auto:it')
    expect(catalog.toolToGroup.get('alpha_one')).toBe('auto:it')
    expect(catalog.groups.get('auto:it')?.tools.map(tool => tool.name).sort())
      .toEqual(['alpha_one', 'alpha_two'])
  })

  it('gates automatic family names by case', () => {
    const families = buildCatalog([
      schema('it_support', 'Provide IT support'),
      schema('it_assets', 'List IT assets'),
    ], [], 4)

    expect(searchTools(families, 'IT', 4).map(match => match.name).sort())
      .toEqual(['it_assets', 'it_support'])
    expect(searchTools(families, 'it', 4)).toEqual([])
    expect(searchTools(families, 'It', 4)).toEqual([])
  })

  it('does not treat uppercase function words as abbreviations', () => {
    const catalog = buildCatalog([
      schema('do_it_now', 'Run the workflow immediately'),
      schema('the_thesaurus', 'Browse synonyms'),
      schema('to_do_list', 'Show the list'),
      schema('in_progress_report', 'Report progress'),
    ], [], 4)

    for (const query of ['DO', 'THE', 'TO', 'IN']) {
      expect(searchTools(catalog, query, 2)).toEqual([])
    }
  })

  it('orders group tool payloads independently of registration order', () => {
    const group = {
      id: 'theme',
      description: 'Theme tools',
      aliases: ['theme'],
      include: ['theme_*'],
    }
    const forward = buildCatalog([
      schema('theme_apply', 'Apply a theme'),
      schema('theme_reset', 'Reset the theme'),
    ], [group], 4)
    const reverse = buildCatalog([
      schema('theme_reset', 'Reset the theme'),
      schema('theme_apply', 'Apply a theme'),
    ], [group], 4)

    expect(searchTools(forward, 'theme_apply', 2)[0]?.groupTools)
      .toEqual(['theme_apply', 'theme_reset'])
    expect(searchTools(reverse, 'theme_apply', 2)[0]?.groupTools)
      .toEqual(['theme_apply', 'theme_reset'])
  })

  it('does not match a pronoun inside a description', () => {
    const mixed = buildCatalog([
      schema('us_map', 'Render a US map'),
      schema('support_contact', 'Contact us for help'),
    ], [], 4)
    const support = buildCatalog([schema('support_contact', 'Contact us for help')], [], 4)

    expect(searchTools(mixed, 'US', 4).map(match => match.name)).toEqual(['us_map'])
    expect(searchTools(mixed, 'us', 4)).toEqual([])
    expect(searchTools(support, 'US', 2)).toEqual([])
  })

  it('lists member tool names and drops the redundant name for singleton families', () => {
    const catalog = buildCatalog(schemas, groups, 4)
    const summary = capabilitySummary(catalog, 100000)

    expect(summary).toContain('member tools listed')
    expect(summary).toContain('browser: browser_click, browser_open')
    expect(summary).toContain('database: db_query, db_tables')
    expect(summary).not.toContain('standalone: standalone')
    expect(summary.split('\n')).toContain('standalone')
  })

  it('sorts members so registration order cannot change the summary', () => {
    const group = {
      id: 'browser',
      description: 'Browser tools',
      aliases: [],
      include: ['browser_*'],
    }
    const forward = buildCatalog([
      schema('browser_open', 'Open a web page'),
      schema('browser_click', 'Click a page element'),
    ], [group], 4)
    const reverse = buildCatalog([
      schema('browser_click', 'Click a page element'),
      schema('browser_open', 'Open a web page'),
    ], [group], 4)

    expect(capabilitySummary(forward, 100000)).toContain('browser: browser_click, browser_open')
    expect(capabilitySummary(reverse, 100000)).toBe(capabilitySummary(forward, 100000))
  })

  it('drops the repeated name for a namespaced singleton family', () => {
    const catalog = buildCatalog([schema('workflow', 'Run a workflow')], [{
      id: 'auto:workflow',
      description: 'Workflow tools',
      aliases: [],
      include: ['workflow'],
    }], 4)
    const summary = capabilitySummary(catalog, 100000)

    expect(summary.split('\n')).toContain('auto:workflow')
    expect(summary).not.toContain('auto:workflow: workflow')
  })

  it('drops the repeated name for a colon-qualified singleton family', () => {
    const catalog = buildCatalog([schema('mcp:fs:read', 'Read a file')], [], 4)
    const summary = capabilitySummary(catalog, 100000)

    expect(summary.split('\n')).toContain('mcp:fs:read')
    expect(summary).not.toContain('mcp:fs:read: mcp:fs:read')
  })

  it('degrades the whole summary to class ids instead of cutting names', () => {
    const catalog = buildCatalog(schemas, groups, 4)
    const summary = capabilitySummary(catalog, 150)

    expect(summary.length).toBeLessThanOrEqual(150)
    expect(summary.split('\n')).toEqual([
      'Deferred capability classes (member tools omitted to fit the budget; search to load definitions):',
      'browser',
      'database',
      'standalone',
    ])
  })

  it('drops whole class lines and counts them when even ids exceed the budget', () => {
    const schemas = Array.from({ length: 20 }, (_, index) => schema(`tool${String(index).padStart(2, '0')}`, 'Tool'))
    const catalog = buildCatalog(schemas, [], 4)
    const summary = capabilitySummary(catalog, 180)
    const [header, ...rest] = summary.split('\n')
    const marker = rest.at(-1) ?? ''
    const omitted = Number(/^… (\d+) more classes omitted$/u.exec(marker)?.[1])

    expect(header).toContain('member tools omitted')
    expect(omitted).toBeGreaterThan(0)
    expect(rest.length - 1 + omitted).toBe(20)
    for (const line of rest.slice(0, -1)) expect(line).toMatch(/^tool\d{2}$/u)
    expect(summary.length).toBeLessThanOrEqual(180)
  })

  it('uses a singular marker when a single class line is omitted', () => {
    const longId = 'z'.repeat(200)
    const catalog = buildCatalog([
      schema('a', 'Tool A'),
      schema('long', 'Tool Long'),
    ], [
      { id: 'a', description: 'Family A', aliases: [], include: ['a'] },
      { id: longId, description: 'Family Long', aliases: [], include: ['long'] },
    ], 4)
    const summary = capabilitySummary(catalog, 160)

    expect(summary.split('\n').at(-1)).toBe('… 1 more class omitted')
  })
})

import { describe, expect, it } from 'vitest'
import { renderSearchText } from '../src/format.js'
import { definitionStillVisible } from '../src/projection.js'

const agentTeams = {
  protocol: 'dsh-progressive-tools/v3',
  mode: 'stable-proxy',
  action: 'search',
  query: 'agent teams',
  matches: [
    {
      name: 'wait_agent',
      group: 'agent-teams',
      definition: 'full:wait_agent@8ff87478',
      loaded: 'full',
      description: 'Wait for input at your next step, including agent messages. Pending input is delivered later.',
      parameters: {
        type: 'object',
        properties: { timeout_ms: { type: 'integer', description: 'Wait duration' } },
      },
    },
    {
      name: 'send_message',
      group: 'agent-teams',
      definition: 'full:send_message@3ba7867b',
      loaded: 'full',
      description: 'Send a message to an agent. Returns delivery confirmation.',
      parameters: {
        type: 'object',
        properties: { agent: { type: 'string' }, message: { type: 'string' } },
        required: ['agent', 'message'],
      },
    },
  ],
  families: [{
    id: 'agent-teams',
    tools: [
      { name: 'team_task_create', contract: 'name-only' },
      { name: 'wait_agent', contract: 'schema' },
      { name: 'send_message', contract: 'schema' },
    ],
  }],
  resume: 'call-1',
}

describe('search text rendering', () => {
  it('renders signatures, first sentences, and family members without bookkeeping', () => {
    const text = renderSearchText(agentTeams)
    expect(text).toContain('wait_agent(timeout_ms?: integer) — Wait for input at your next step, including agent messages. Pending input is delivered later. @wait_agent@8ff87478')
    expect(text).toContain('send_message(agent: string, message: string) — Send a message to an agent. Returns delivery confirmation. @send_message@3ba7867b')
    expect(text).toContain('family agent-teams: team_task_create, wait_agent*, send_message*')
    expect(text).toContain('(* = schema here; ! = signature only; ~ = Skill contract; others name-only)')
    expect(text).not.toContain('"protocol"')
    expect(text).not.toContain('resume')
    expect(text).not.toContain('"definition"')
    expect(text).not.toContain('"loaded"')
  })

  it('keeps optional markers, enums, and array item types', () => {
    const text = renderSearchText({
      action: 'search',
      matches: [{
        name: 'configure',
        loaded: 'full',
        description: 'Configure a target.',
        parameters: {
          type: 'object',
          properties: {
            mode: { type: 'string', enum: ['fast', 'safe'] },
            tags: { type: 'array', items: { type: 'string' } },
            limit: { type: 'integer' },
          },
          required: ['mode'],
        },
      }],
      families: [],
    })
    expect(text).toContain('configure(mode: "fast" | "safe", tags?: array<string>, limit?: integer) — Configure a target.')
  })

  it('includes the canonical schema when a signature would hide nested structure', () => {
    const text = renderSearchText({
      action: 'search',
      matches: [{
        name: 'workflow',
        loaded: 'full',
        description: 'Run a workflow.',
        parameters: {
          type: 'object',
          properties: {
            meta: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
          },
          required: ['meta'],
        },
      }],
      families: [],
    })
    expect(text).toContain('workflow(meta: object) — Run a workflow.')
    expect(text).toContain('  schema: {"type":"object","properties":{"meta":{"type":"object","properties":{"name":{"type":"string"}},"required":["name"]}},"required":["meta"]}')
  })

  it('forces the canonical schema for every match when reload asks for it', () => {
    const text = renderSearchText(agentTeams, { full: true })
    expect(text).toContain('  schema: {"type":"object","properties":{"timeout_ms":{"type":"integer","description":"Wait duration"}}}')
    expect(text).toContain('  schema: {"type":"object","properties":{"agent":{"type":"string"},"message":{"type":"string"}},"required":["agent","message"]}')
  })

  it('marks a repeated definition as a signature only', () => {
    const text = renderSearchText({
      action: 'search',
      matches: [{ name: 'db_query', group: 'database', loaded: 'repeat' }],
      families: [{ id: 'database', tools: [{ name: 'db_query', contract: 'schema' }] }],
    })
    expect(text).toContain('db_query  (signature already in history)')
    expect(text).toContain('family database: db_query!')
  })

  it('renders a status listing as families with their members', () => {
    const text = renderSearchText({
      action: 'status',
      matches: [],
      groups: [
        { id: 'browser', description: 'Browser navigation', tools: ['browser_open', 'browser_click'] },
        { id: 'database', description: 'Database queries', tools: ['db_query'] },
      ],
    })
    expect(text).toContain('catalog: 3 tools in 2 families')
    expect(text).toContain('browser — Browser navigation')
    expect(text).toContain('  browser_open, browser_click')
  })

  it('keeps the no-match safeguard and budget notices', () => {
    const empty = renderSearchText({ action: 'search', query: 'nope', matches: [], families: [] })
    expect(empty).toContain('No deferred tool matched "nope". Do not invent a call; search a more specific capability query.')
    const budget = renderSearchText({
      action: 'search',
      query: 'many',
      matches: [{ name: 'a', loaded: 'full', description: 'A.', parameters: { type: 'object', properties: {} } }],
      families: [],
      budget: { exceeded: true, omitted: 2, singleDefinitionExceedsBudget: false },
    })
    expect(budget).toContain('(2 definition(s) omitted by the result budget; narrow the query)')
    const both = renderSearchText({
      action: 'search',
      query: 'many',
      matches: [{ name: 'a', loaded: 'full', description: 'A.', parameters: { type: 'object', properties: {} } }],
      families: [],
      budget: { exceeded: true, omitted: 2, singleDefinitionExceedsBudget: true },
    })
    expect(both).toContain('(the top match exceeds the result budget; narrow the query)')
    expect(both).toContain('(2 definition(s) omitted by the result budget; narrow the query)')
  })

  it('cuts a long description at a real sentence end, not at an abbreviation', () => {
    const firstSentence = 'e.g. open the browser page to inspect rendered elements and read their text.'
    const text = renderSearchText({
      action: 'search',
      matches: [{
        name: 'browser_open',
        loaded: 'full',
        description: `${firstSentence} Use the page handle afterwards for every follow-up action you take.`,
        parameters: { type: 'object', properties: {} },
      }],
      families: [],
    })
    expect(text).toContain(`— ${firstSentence}`)
    expect(text).toContain('inspect rendered elements')
    expect(text).not.toContain('— e.g.  (')
  })

  it('includes the canonical schema for constrained scalars', () => {
    const text = renderSearchText({
      action: 'search',
      matches: [{
        name: 'probe',
        loaded: 'full',
        description: 'Probe a target.',
        parameters: {
          type: 'object',
          properties: {
            pat: { type: 'string', pattern: '^[a-f0-9]{8}$' },
            fmt: { type: 'string', format: 'date-time' },
            plain: { type: 'string' },
          },
        },
      }],
      families: [],
    })
    expect(text).toContain('  schema: {"type":"object","properties":{"pat":{"type":"string","pattern":"^[a-f0-9]{8}$"},"fmt":{"type":"string","format":"date-time"},"plain":{"type":"string"}}}')
    expect(text).toContain('probe(pat?: string, fmt?: string, plain?: string) — Probe a target.')
  })

  it('caps a long description without splitting surrogate pairs', () => {
    const text = renderSearchText({
      action: 'search',
      matches: [{ name: 'huge', loaded: 'full', description: `${'x'.repeat(138)}😀 and more text after the cap`, parameters: { type: 'object', properties: {} } }],
      families: [],
    })
    expect(text.length).toBeLessThan(400)
    expect(text).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u)
  })

  it('binds the in-history marker to the tool name', () => {
    expect(definitionStillVisible('notes_read() — see @db_query@deadbeef', 'db_query', 'deadbeef')).toBe(true)
    expect(definitionStillVisible('notes_read() — see @db_query@deadbeef', 'other_tool', 'deadbeef')).toBe(false)
    expect(definitionStillVisible('notes_read() — see @db_query@deadbeef', 'db_query', 'cafebabe')).toBe(false)
    expect(definitionStillVisible('old log {"definition":"full:db_query@deadbeef"}', 'db_query', 'deadbeef')).toBe(true)
    expect(definitionStillVisible('nothing here', 'db_query', 'deadbeef')).toBe(false)
  })
})

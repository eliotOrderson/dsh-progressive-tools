import { describe, expect, it } from 'vitest'
import { renderSearchText } from '../src/render/search-text.js'

const agentTeams = {
  protocol: 'dsh-progressive-tools/v3',
  mode: ['stable-proxy'],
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
  it('renders signatures without parameter prose or family members by default', () => {
    const text = renderSearchText(agentTeams)
    expect(text).toContain('wait_agent(timeout_ms?: integer) — Wait for input at your next step, including agent messages. Pending input is delivered later.')
    expect(text).toContain('send_message(agent: string, message: string) — Send a message to an agent. Returns delivery confirmation.')
    expect(text).not.toContain('  timeout_ms')
    expect(text).not.toContain('family agent-teams')
    expect(text).not.toContain('(* =')
    expect(text).not.toContain('Call a loaded exact match directly')
  })

  it('adds parameter descriptions when requested', () => {
    const text = renderSearchText(agentTeams, { parameterDescriptions: true })
    expect(text).toContain('  timeout_ms?: integer — Wait duration')
    expect(text).toContain('  agent: string')
    expect(text).toContain('  message: string')
    expect(text).not.toContain('family agent-teams')
  })

  it('shows family members and the marker legend when requested', () => {
    const text = renderSearchText(agentTeams, { family: true })
    expect(text).toContain('family agent-teams: team_task_create, wait_agent*, send_message*')
    expect(text).toContain('(* = schema in this result; ! = already in history; ~ = Skill contract; unmarked = dispatchable, definition not in this result — search the exact name)')
    expect(text).not.toContain('Call a loaded exact match directly')
  })

  it('leaves no definition marker in model-facing search text', () => {
    const text = renderSearchText(agentTeams)
    expect(text).not.toContain('@wait_agent@')
    expect(text).not.toContain('@send_message@')
  })

  it('keeps optional markers, enums, and array item types', () => {
    const text = renderSearchText({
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

  it('flattens nested structure without a JSON schema', () => {
    const text = renderSearchText({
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
    expect(text).toContain('  meta.name: string')
    expect(text).not.toContain('schema:')
    expect(text).not.toContain('"type"')
  })

  it('adds nested descriptions only when requested', () => {
    const value = {
      matches: [{
        name: 'workflow',
        loaded: 'full',
        description: 'Run a workflow.',
        parameters: {
          type: 'object',
          properties: {
            meta: {
              type: 'object',
              description: 'Metadata block.',
              properties: { name: { type: 'string', description: 'Workflow name.' } },
              required: ['name'],
            },
          },
          required: ['meta'],
        },
      }],
      families: [],
    }
    const compact = renderSearchText(value)
    expect(compact).toContain('  meta.name: string')
    expect(compact).not.toContain('Metadata block.')
    expect(compact).not.toContain('Workflow name.')

    const described = renderSearchText(value, { parameterDescriptions: true })
    expect(described).toContain('  meta: object — Metadata block.')
    expect(described).toContain('  meta.name: string — Workflow name.')
  })

  it('renders scalar parameter descriptions without a JSON schema', () => {
    const text = renderSearchText({
      matches: [{
        name: 'glob',
        loaded: 'full',
        description: 'Find files.',
        parameters: {
          type: 'object',
          properties: {
            pattern: { type: 'string', description: 'Glob pattern to match paths. A pattern without "/" matches basenames.' },
            path: { type: 'string', description: 'Directory to search. Defaults to the workspace.' },
          },
          required: ['pattern'],
        },
      }],
      families: [],
    }, { parameterDescriptions: true })
    expect(text).toContain('glob(pattern: string, path?: string) — Find files.')
    expect(text).toContain('  pattern: string — Glob pattern to match paths. A pattern without "/" matches basenames.')
    expect(text).toContain('  path?: string — Directory to search. Defaults to the workspace.')
    expect(text).not.toContain('schema:')
  })

  it('shows constrained scalar fields as flat rows', () => {
    const text = renderSearchText({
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
    expect(text).toContain('probe(pat?: string, fmt?: string, plain?: string) — Probe a target.')
    expect(text).toContain('  pat?: string [pattern: "^[a-f0-9]{8}$"]')
    expect(text).toContain('  fmt?: string [format: "date-time"]')
    expect(text).not.toContain('  plain')
    expect(text).not.toContain('schema:')
  })

  it('marks a repeated definition as a signature only', () => {
    const text = renderSearchText({
      matches: [{ name: 'db_query', group: 'database', loaded: 'repeat' }],
      families: [{ id: 'database', tools: [{ name: 'db_query', contract: 'schema' }] }],
    }, { family: true })
    expect(text).toContain('db_query  (signature already in history)')
    expect(text).toContain('family database: db_query!')
  })

  it('documents every family marker the renderer emits', () => {
    const text = renderSearchText({
      matches: [{ name: 'loaded_tool', group: 'demo', loaded: 'repeat' }],
      families: [{
        id: 'demo',
        tools: [
          { name: 'loaded_tool', contract: 'schema' },
          { name: 'schema_tool', contract: 'schema' },
          { name: 'skill_tool', contract: 'skill' },
          { name: 'plain_tool', contract: 'name-only' },
        ],
      }],
    }, { family: true })
    expect(text).toContain('family demo: loaded_tool!, schema_tool*, skill_tool~, plain_tool')
    const legend = text.split('\n').find(line => line.startsWith('(')) ?? ''
    expect(legend).toContain('* = schema in this result')
    expect(legend).toContain('! = already in history')
    expect(legend).toContain('~ = Skill contract')
    expect(legend).toContain('unmarked = dispatchable')
    expect(legend).toContain('definition not in this result')
    expect(legend).not.toContain('schema unseen')
    expect(legend).toContain('search the exact name')
  })

  it('renders the direct-call legend without a next-step instruction', () => {
    const text = renderSearchText({
      matches: [{
        name: 'loaded_tool',
        group: 'demo',
        loaded: 'full',
        description: 'Loaded tool.',
        parameters: { type: 'object', properties: {} },
      }],
      families: [{
        id: 'demo',
        tools: [
          { name: 'loaded_tool', contract: 'schema' },
          { name: 'sibling_tool', contract: 'name-only' },
        ],
      }],
      directCallableTools: ['loaded_tool'],
    }, { family: true })
    expect(text).toContain('loaded_tool() — Loaded tool.')
    expect(text).not.toContain('Call a loaded exact match directly on the next step')
    expect(text).toContain('unmarked = definition not loaded')
    expect(text).toContain('dispatch it with tool_dispatch')
    expect(text).not.toContain('dispatchable')
  })

  it('keeps the no-match safeguard and budget notices', () => {
    const empty = renderSearchText({ query: 'nope', matches: [], families: [] })
    expect(empty).toContain('No deferred tool matched "nope". If that was an exact tool name, it is not in the catalog; otherwise retry with task-oriented capability words. Do not invent a call.')
    const budget = renderSearchText({
      query: 'many',
      matches: [{ name: 'a', loaded: 'full', description: 'A.', parameters: { type: 'object', properties: {} } }],
      families: [],
      budget: { exceeded: true, omitted: 2, singleDefinitionExceedsBudget: false },
    })
    expect(budget).toContain('(2 definition(s) omitted by the result budget; narrow the query)')
    const both = renderSearchText({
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

  it('caps a long description without splitting surrogate pairs', () => {
    const text = renderSearchText({
      matches: [{ name: 'huge', loaded: 'full', description: `${'x'.repeat(138)}😀 and more text after the cap`, parameters: { type: 'object', properties: {} } }],
      families: [],
    })
    expect(text.length).toBeLessThan(400)
    expect(text).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u)
  })
})

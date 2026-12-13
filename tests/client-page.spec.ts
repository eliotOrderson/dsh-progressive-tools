import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

const SOURCE = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const PACKAGE = '@mr.robot/dsh-progressive-tools'

interface Node {
  readonly type: unknown
  readonly props: Record<string, unknown>
  readonly children: readonly unknown[]
}

interface Runtime {
  React: Record<string, unknown>
  reset(): void
}

function createRuntime(): Runtime {
  const hooks: { value?: unknown; ran?: boolean; current?: unknown }[] = []
  let index = 0
  const React = {
    Fragment: 'Fragment',
    createElement: (type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): Node => ({
      type,
      props: props ?? {},
      children,
    }),
    useState(initial: unknown) {
      const at = index++
      const hook = hooks[at] ?? (hooks[at] = {})
      if (!('value' in hook)) hook.value = typeof initial === 'function' ? (initial as () => unknown)() : initial
      return [hook.value, (next: unknown) => {
        hook.value = typeof next === 'function' ? (next as (value: unknown) => unknown)(hook.value) : next
      }]
    },
    useEffect(effect: () => unknown) {
      const at = index++
      const hook = hooks[at] ?? (hooks[at] = {})
      if (hook.ran === true) return
      hook.ran = true
      effect()
    },
    useMemo(factory: () => unknown) {
      index += 1
      return factory()
    },
    useRef(initial: unknown) {
      const at = index++
      const hook = hooks[at] ?? (hooks[at] = {})
      if (!('current' in hook)) hook.current = initial
      return hook
    },
  }
  return {
    React,
    reset: () => { index = 0 },
  }
}

/** Expand nested function components; the page's own components are hook-free. */
function expand(node: unknown): unknown {
  if (node === null || node === undefined || typeof node !== 'object' || Array.isArray(node)) return node
  const element = node as Node
  return typeof element.type === 'function'
    ? (element.type as (props: Record<string, unknown>) => unknown)(element.props)
    : node
}

function texts(node: unknown): string[] {
  const value = expand(node)
  if (Array.isArray(value)) return value.flatMap(texts)
  if (typeof value === 'string' || typeof value === 'number') return [String(value)]
  if (value === null || value === undefined || typeof value !== 'object') return []
  return (value as Node).children.flatMap(texts)
}

function findAll(node: unknown, predicate: (element: Node) => boolean, found: Node[] = []): Node[] {
  const value = expand(node)
  if (Array.isArray(value)) {
    for (const child of value) findAll(child, predicate, found)
    return found
  }
  if (value === null || value === undefined || typeof value !== 'object') return found
  const element = value as Node
  if (predicate(element)) found.push(element)
  for (const child of element.children) findAll(child, predicate, found)
  return found
}

function loadModule() {
  const runtime = createRuntime()
  let factory: ((require: (id: string) => unknown) => { inject: string[]; apply(ctx: unknown): void }) | undefined
  const sandbox = {
    setTimeout,
    clearTimeout,
    window: {
      __ModuleLoader__: {
        load: (entry: { id: string; factory: typeof factory }) => { factory = entry.factory },
      },
    },
  }
  runInNewContext(SOURCE, sandbox)
  if (factory === undefined) throw new Error('client bundle did not register a factory')
  return { module: factory(id => id === 'react' ? runtime.React : {}), runtime }
}

function translate(dict: Record<string, string>) {
  return (key: string, params?: Record<string, unknown>): string => {
    const template = dict[key] ?? key
    if (params === undefined) return template
    return template.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match)
  }
}

const catalog = {
  tools: [
    { name: 'bash', description: 'Runs commands.', fixed: false, enabled: false },
    { name: 'read', description: 'Reads files.', fixed: false, enabled: true },
    { name: 'tool_search', description: 'Finds tools.', fixed: true, enabled: true },
  ],
  patterns: ['read'],
  autoload: false,
}

function setupPage(overrides: Partial<typeof catalog> = {}, saveError?: string, commitOnError = false, locale: 'en' | 'zh' = 'en') {
  const served = { ...catalog, ...overrides }
  const localeDictionaries: Record<string, Record<string, string>> = {}
  const writes: string[][] = []
  let registration: { options: Record<string, unknown>; component: (props: unknown) => unknown } | undefined
  const ctx = {
    effect: (effect: () => unknown) => effect(),
    locale: {
      register: (_ns: string, dictionaries: Record<string, Record<string, string>>) => {
        Object.assign(localeDictionaries, dictionaries)
        return () => {}
      },
      bind: () => translate(localeDictionaries[locale] ?? {}),
    },
    connection: {
      rpc: {
        call: async (_channel: string, endpoint: string, payload: { args: { patterns?: string[] } }) => {
          if (endpoint === 'progressiveTools/setVisible') {
            const patterns = payload.args.patterns ?? []
            writes.push(patterns)
            if (saveError !== undefined) {
              if (commitOnError) {
                served.patterns = patterns
                served.tools = served.tools.map(tool => tool.fixed ? tool : { ...tool, enabled: patterns.includes(tool.name) })
              }
              throw new Error(saveError)
            }
            return { ok: true, value: { saved: true, patterns } }
          }
          return { ok: true, value: served }
        },
      },
    },
    slots: {
      inject: (_owner: string, register: () => void) => register(),
      register: (options: Record<string, unknown>, component: (props: unknown) => unknown) => {
        if (options.name === 'plugins.bundle.config') registration = { options, component }
        return () => {}
      },
    },
  }
  const { module, runtime } = loadModule()
  module.apply(ctx)
  if (registration === undefined) throw new Error('page was not registered')
  return { module, runtime, registration, writes, localeDictionaries }
}

async function renderPage(registration: { options: Record<string, unknown>; component: (props: unknown) => unknown }, runtime: Runtime) {
  const injected = (registration.options.inject as () => Record<string, unknown>)()
  const props = { ...injected, view: 'page' }
  let tree: unknown
  for (let pass = 0; pass < 6; pass += 1) {
    runtime.reset()
    tree = registration.component(props)
    await new Promise(resolve => setTimeout(resolve, 0))
    runtime.reset()
    tree = registration.component(props)
  }
  return tree
}

function renderAgain(registration: { options: Record<string, unknown>; component: (props: unknown) => unknown }, runtime: Runtime) {
  runtime.reset()
  return registration.component({ ...(registration.options.inject as () => Record<string, unknown>)(), view: 'page' })
}

function groupToggles(tree: unknown): Node[] {
  return findAll(tree, node => node.type === 'button' && node.props.className === 'dpt-group-toggle')
}

function expandAllGroups(
  registration: { options: Record<string, unknown>; component: (props: unknown) => unknown },
  runtime: Runtime,
  tree: unknown,
) {
  for (const button of groupToggles(tree)) {
    if (button.props['aria-expanded'] === false) (button.props.onClick as () => void)()
  }
  return renderAgain(registration, runtime)
}

describe('management page client', () => {
  it('registers on the bundle configuration slot with the package key', () => {
    const { module, registration } = setupPage()
    expect(module.inject).toEqual(['slots', 'locale', 'connection'])
    expect(registration.options.name).toBe('plugins.bundle.config')
    expect(registration.options.key).toBe(PACKAGE)
    expect(registration.options.locale).toBe('progressiveTools')
  })


  it('splits tools into enabled and not-enabled groups', async () => {
    const { registration, runtime } = setupPage()
    let tree = await renderPage(registration, runtime)
    const headings = findAll(tree, node => node.type === 'h4').map(node => texts(node).join(''))
    expect(headings).toEqual(['Enabled (2)', 'Not enabled (1)'])
    tree = expandAllGroups(registration, runtime, tree)
    const switches = findAll(tree, node => node.props.role === 'switch')
    expect(switches.map(node => [node.props['aria-label'], node.props['aria-checked']])).toEqual([
      ['Toggle tool_search', true],
      ['Toggle read', true],
      ['Toggle bash', false],
    ])
  })

  it('groups built-in tools by function and plugin tools by plugin', async () => {
    const tool = (name: string, enabled = false) => ({ name, description: `${name} fixture`, fixed: false, enabled })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'tool_search', description: 'Finds tools.', fixed: true, enabled: true },
        { name: 'read', description: 'Reads files.', fixed: false, enabled: true },
        tool('glob'),
        tool('grep'),
        tool('job_list'),
        tool('web_fetch'),
        tool('web_search'),
        tool('ide_lsp'),
        tool('task_board_list'),
        tool('web_crawl'),
      ],
      patterns: ['read'],
    })
    const tree = await renderPage(registration, runtime)
    const sources = findAll(tree, node => node.type === 'h5').map(node => texts(node).join(''))
    expect(sources).toEqual(['DSH built-in', 'Plugins'])
    expect(texts(tree).join(' ')).not.toContain('grouped by function')
    const groups = findAll(tree, node => node.type === 'h6').map(node => texts(node).join(''))
    expect(groups).toEqual([
      'Files & directories (2)',
      'Shell & terminal (1)',
      'Web (2)',
      'IDE Bridge (1)',
      'Task Board (1)',
      'Web Search Extend (1)',
    ])
    const expanded = expandAllGroups(registration, runtime, tree)
    const switches = findAll(expanded, node => node.props.role === 'switch')
    expect(switches.map(node => node.props['aria-label'])).toEqual([
      'Toggle tool_search',
      'Toggle read',
      'Toggle glob',
      'Toggle grep',
      'Toggle job_list',
      'Toggle web_fetch',
      'Toggle web_search',
      'Toggle ide_lsp',
      'Toggle task_board_list',
      'Toggle web_crawl',
    ])
  })

  it('classifies host tools beyond the base surface as built-in', async () => {
    const tool = (name: string) => ({ name, description: `${name} fixture`, fixed: false, enabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'read', description: 'Reads files.', fixed: false, enabled: true },
        tool('create_worktree'),
        tool('str_replace_editor'),
        tool('interrupt_agent'),
        tool('session_event_read'),
        tool('session_search'),
        tool('ralph'),
        tool('propose_action'),
        tool('cordis_inspect_list'),
        tool('ide_lsp'),
        tool('acme_deploy'),
        tool('cua'),
        tool('lsp'),
        tool('subagent'),
        tool('cordis_define'),
        tool('cordis_run'),
        tool('terminal_list'),
        tool('job_output'),
        tool('read_page'),
        tool('x_search'),
      ],
      patterns: ['read'],
    })
    const tree = await renderPage(registration, runtime)
    const groups = findAll(tree, node => node.type === 'h6').map(node => texts(node).join(''))
    expect(groups).toEqual([
      'Files & directories (2)',
      'Shell & terminal (2)',
      'Agents & collaboration (2)',
      'Sessions & history (2)',
      'Workflow & automation (1)',
      'Interaction & display (2)',
      'Tools & skills (4)',
      'Acme (1)',
      'IDE Bridge (1)',
      'Web & X Search (2)',
    ])
  })

  it('keeps generic verb prefixes in their two-token family', async () => {
    const tool = (name: string) => ({ name, description: `${name} fixture`, fixed: false, enabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'read', description: 'Reads files.', fixed: false, enabled: true },
        tool('get_config'),
        tool('get_user'),
        tool('get_user_detail'),
        tool('list_issues'),
        tool('mystery'),
      ],
      patterns: ['read'],
    })
    const tree = await renderPage(registration, runtime)
    const groups = findAll(tree, node => node.type === 'h6').map(node => texts(node).join(''))
    expect(groups).toEqual(['Get Config (1)', 'Get User (2)', 'List Issues (1)', 'Other plugins (1)'])
    const expanded = expandAllGroups(registration, runtime, tree)
    const switches = findAll(expanded, node => node.props.role === 'switch')
    expect(switches.map(node => node.props['aria-label'])).toEqual([
      'Toggle read',
      'Toggle get_config',
      'Toggle get_user',
      'Toggle get_user_detail',
      'Toggle list_issues',
      'Toggle mystery',
    ])
  })

  it('renders plugin group titles in the active locale', async () => {
    const tool = (name: string) => ({ name, description: `${name} fixture`, fixed: false, enabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'read', description: 'Reads files.', fixed: false, enabled: true },
        tool('ide_lsp'),
        tool('task_board_list'),
        tool('read_page'),
        tool('x_search'),
        tool('acme_deploy'),
        tool('mystery'),
      ],
      patterns: ['read'],
    }, undefined, false, 'zh')
    const tree = await renderPage(registration, runtime)
    const groups = findAll(tree, node => node.type === 'h6').map(node => texts(node).join(''))
    expect(groups).toEqual(['Acme (1)', 'IDE 桥接 (1)', '任务看板 (1)', '网页与 X 搜索 (2)', '其他插件 (1)'])
  })

  it('renders empty sections without groups', async () => {
    const { registration, runtime } = setupPage({ tools: [], patterns: [] })
    const tree = await renderPage(registration, runtime)
    expect(findAll(tree, node => node.type === 'h6')).toHaveLength(0)
    const text = texts(tree).join(' ')
    expect(text).toContain('No tools are enabled.')
    expect(text).toContain('Every tool is enabled.')
  })

  it('keeps an unknown plugin family together', async () => {
    const tool = (name: string) => ({ name, description: `${name} fixture`, fixed: false, enabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'read', description: 'Reads files.', fixed: false, enabled: true },
        tool('acme_deploy'),
        tool('acme_rollback'),
        tool('mystery'),
      ],
      patterns: ['read'],
    })
    const tree = await renderPage(registration, runtime)
    const groups = findAll(tree, node => node.type === 'h6').map(node => texts(node).join(''))
    expect(groups).toEqual(['Acme (2)', 'Other plugins (1)'])
    const expanded = expandAllGroups(registration, runtime, tree)
    const switches = findAll(expanded, node => node.props.role === 'switch')
    expect(switches.map(node => node.props['aria-label'])).toEqual([
      'Toggle read',
      'Toggle acme_deploy',
      'Toggle acme_rollback',
      'Toggle mystery',
    ])
  })

  it('expands and collapses each section and pending group', async () => {
    const { registration, runtime } = setupPage()
    let tree = await renderPage(registration, runtime)
    const heading = (id: string) => {
      const index = id === 'dpt-enabled-tools' ? 0 : 1
      const toggle = findAll(tree, node => node.props.className === 'dpt-section-toggle')[index]
      if (toggle === undefined) throw new Error(`${id} toggle missing`)
      return toggle
    }
    expect(heading('dpt-enabled-tools').props['aria-expanded']).toBe(true)
    expect(heading('dpt-enabled-tools').props['aria-controls']).toBe('dpt-enabled-tools')
    expect(heading('dpt-pending-tools').props['aria-expanded']).toBe(true)
    expect(heading('dpt-pending-tools').props['aria-controls']).toBe('dpt-pending-tools')
    expect(groupToggles(tree).every(node => node.props['aria-expanded'] === false)).toBe(true)
    expect(findAll(tree, node => node.props.role === 'switch').map(node => node.props['aria-label'])).toEqual([
      'Toggle tool_search',
      'Toggle read',
    ])

    ;(heading('dpt-enabled-tools').props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(heading('dpt-enabled-tools').props['aria-expanded']).toBe(false)
    expect(findAll(tree, node => node.props['aria-controls'] === 'dpt-enabled-tools')).toHaveLength(0)
    expect(findAll(tree, node => node.props.role === 'switch')).toHaveLength(0)

    ;(heading('dpt-pending-tools').props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(heading('dpt-pending-tools').props['aria-expanded']).toBe(false)
    expect(findAll(tree, node => node.props['aria-controls'] === 'dpt-pending-tools')).toHaveLength(0)
    expect(groupToggles(tree)).toHaveLength(0)

    ;(heading('dpt-pending-tools').props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    const groups = groupToggles(tree)
    expect(groups).toHaveLength(1)
    expect(groups[0]?.props['aria-expanded']).toBe(false)
    expect(findAll(tree, node => node.props.role === 'switch')).toHaveLength(0)

    const onlyGroup = groups[0]
    if (onlyGroup === undefined) throw new Error('pending group missing')
    ;(onlyGroup.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(groupToggles(tree)[0]?.props['aria-expanded']).toBe(true)
    expect(findAll(tree, node => node.props.role === 'switch').map(node => node.props['aria-label'])).toEqual([
      'Toggle bash',
    ])

    const reopened = groupToggles(tree)[0]
    if (reopened === undefined) throw new Error('pending group missing')
    ;(reopened.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(groupToggles(tree)[0]?.props['aria-expanded']).toBe(false)
    expect(findAll(tree, node => node.props.role === 'switch')).toHaveLength(0)
  })

  it('toggles pending subgroups independently and keeps them collapsed by default', async () => {
    const tool = (name: string) => ({ name, description: `${name} fixture`, fixed: false, enabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'read', description: 'Reads files.', fixed: false, enabled: true },
        tool('glob'),
        tool('grep'),
        tool('job_list'),
      ],
      patterns: ['read'],
    })
    let tree = await renderPage(registration, runtime)
    let groups = groupToggles(tree)
    expect(groups.map(node => texts(node).join(''))).toEqual(['Files & directories (2)', 'Shell & terminal (1)'])
    expect(groups.every(node => node.props['aria-expanded'] === false)).toBe(true)
    expect(findAll(tree, node => node.props.role === 'switch')).toHaveLength(1)

    const files = groups[0]
    if (files === undefined) throw new Error('files group missing')
    ;(files.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    groups = groupToggles(tree)
    expect(groups[0]?.props['aria-expanded']).toBe(true)
    expect(groups[1]?.props['aria-expanded']).toBe(false)
    expect(findAll(tree, node => node.props['aria-label'] === 'Toggle glob')).toHaveLength(1)
    expect(findAll(tree, node => node.props['aria-label'] === 'Toggle job_list')).toHaveLength(0)

    const shell = groups[1]
    if (shell === undefined) throw new Error('shell group missing')
    ;(shell.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    groups = groupToggles(tree)
    expect(groups[0]?.props['aria-expanded']).toBe(true)
    expect(groups[1]?.props['aria-expanded']).toBe(true)
    expect(findAll(tree, node => node.props['aria-label'] === 'Toggle job_list')).toHaveLength(1)
  })

  it('locks the switches when autoload supplies the surface', async () => {
    const { registration, runtime } = setupPage({
      autoload: true,
      tools: catalog.tools.map(tool => ({ ...tool, enabled: true })),
    })
    const tree = await renderPage(registration, runtime)
    const switches = findAll(tree, node => node.props.role === 'switch')
    expect(switches.every(node => node.props.disabled === true)).toBe(true)
    expect(texts(tree).join(' ')).toContain('autoloadMaxTools')
  })

  it('writes an explicit visibility list when a tool is turned off', async () => {
    const { registration, runtime, writes } = setupPage()
    const tree = await renderPage(registration, runtime)
    const toggle = findAll(tree, node => node.props['aria-label'] === 'Toggle read')[0]
    if (toggle === undefined) throw new Error('read switch missing')
    ;(toggle.props.onClick as () => void)()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(writes).toEqual([[]])
  })

  it('adds a tool back to the visibility list', async () => {
    const { registration, runtime, writes } = setupPage()
    const tree = expandAllGroups(registration, runtime, await renderPage(registration, runtime))
    const toggle = findAll(tree, node => node.props['aria-label'] === 'Toggle bash')[0]
    if (toggle === undefined) throw new Error('bash switch missing')
    ;(toggle.props.onClick as () => void)()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(writes).toEqual([['read', 'bash']])
  })

  it('reverts and reports a refused save', async () => {
    const { registration, runtime } = setupPage({}, 'profile is read-only')
    const tree = await renderPage(registration, runtime)
    const toggle = findAll(tree, node => node.props['aria-label'] === 'Toggle read')[0]
    if (toggle === undefined) throw new Error('read switch missing')
    ;(toggle.props.onClick as () => void)()
    await new Promise(resolve => setTimeout(resolve, 900))
    runtime.reset()
    const next = registration.component({ ...(registration.options.inject as () => Record<string, unknown>)(), view: 'page' })
    const alert = findAll(next, node => node.props.role === 'alert')
    expect(alert).toHaveLength(1)
    expect(texts(alert[0]).join('')).toBe('profile is read-only')
    const switches = findAll(expandAllGroups(registration, runtime, next), node => node.props.role === 'switch')
    expect(switches.map(node => node.props['aria-checked'])).toEqual([true, true, false])
  })

  it('keeps the flip when the answer is lost but the write landed', async () => {
    const { registration, runtime } = setupPage({}, 'connection reset', true)
    const tree = expandAllGroups(registration, runtime, await renderPage(registration, runtime))
    const toggle = findAll(tree, node => node.props['aria-label'] === 'Toggle bash')[0]
    if (toggle === undefined) throw new Error('bash switch missing')
    ;(toggle.props.onClick as () => void)()
    await new Promise(resolve => setTimeout(resolve, 1600))
    runtime.reset()
    const next = registration.component({ ...(registration.options.inject as () => Record<string, unknown>)(), view: 'page' })
    expect(findAll(next, node => node.props.role === 'alert')).toHaveLength(0)
    const switches = findAll(expandAllGroups(registration, runtime, next), node => node.props.role === 'switch')
    expect(switches.map(node => node.props['aria-checked'])).toEqual([true, true, true])
  })

  it('moves a toggled tool between the groups without remounting', async () => {
    const { registration, runtime } = setupPage()
    let tree = await renderPage(registration, runtime)
    const toggle = findAll(tree, node => node.props['aria-label'] === 'Toggle read')[0]
    if (toggle === undefined) throw new Error('read switch missing')
    ;(toggle.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    const headings = findAll(tree, node => node.type === 'h4').map(node => texts(node).join(''))
    expect(headings).toEqual(['Enabled (1)', 'Not enabled (2)'])
    const groups = findAll(tree, node => node.type === 'h6').map(node => texts(node).join(''))
    expect(groups).toEqual(['Files & directories (1)', 'Shell & terminal (1)'])
  })

  it('does not resurrect a disabled tool on the next toggle', async () => {
    const { registration, runtime, writes } = setupPage()
    let tree = await renderPage(registration, runtime)
    const read = findAll(tree, node => node.props['aria-label'] === 'Toggle read')[0]
    if (read === undefined) throw new Error('read switch missing')
    ;(read.props.onClick as () => void)()
    await new Promise(resolve => setTimeout(resolve, 300))
    tree = expandAllGroups(registration, runtime, renderAgain(registration, runtime))
    const bash = findAll(tree, node => node.props['aria-label'] === 'Toggle bash')[0]
    if (bash === undefined) throw new Error('bash switch missing')
    ;(bash.props.onClick as () => void)()
    await new Promise(resolve => setTimeout(resolve, 40))
    expect(writes).toEqual([[], ['bash']])
  })
})

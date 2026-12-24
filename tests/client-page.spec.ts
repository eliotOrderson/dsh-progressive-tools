import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { buildCatalog } from '../src/catalog/build.js'
import { searchTools } from '../src/catalog/search.js'
import { resolveConfig } from '../src/config/resolve.js'
import { classifyTools } from '../src/shared/classify.js'
import { indexFromCatalog } from '../src/shared/search-catalog.js'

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
    { name: 'bash', description: 'Runs commands.', fixed: false, fixedReason: null, enabled: false, disabled: false },
    { name: 'read', description: 'Reads files.', fixed: false, fixedReason: null, enabled: true, disabled: false },
    { name: 'tool_search', description: 'Finds tools.', fixed: true, fixedReason: 'plugin', enabled: true, disabled: false },
  ],
  patterns: ['read'],
  disabled: [] as string[],
  autoload: false,
}

interface Write {
  visible: string[]
  disabled: string[]
}

function setupPage(
  overrides: Partial<typeof catalog> = {},
  saveError?: string,
  commitOnError = false,
  locale: 'en' | 'zh' = 'en',
  legacySnapshot = false,
) {
  const base = { ...catalog, ...overrides }
  const classified = classifyTools(base.tools.map(tool => tool.name))
  const config = resolveConfig({})
  const search = indexFromCatalog(buildCatalog(
    base.tools.map(tool => ({ name: tool.name, description: tool.description, parameters: {} })),
    config.groups,
    config.charactersPerToken,
  ))
  const served = legacySnapshot ? base : {
    ...base,
    groups: classified.groups,
    tools: base.tools.map(tool => ({ ...tool, group: classified.groupOf.get(tool.name) ?? 'plugin:other' })),
    search,
  }
  const localeDictionaries: Record<string, Record<string, string>> = {}
  const writes: Write[] = []
  let registration: { options: Record<string, unknown>; component: (props: unknown) => unknown } | undefined
  const ctx = {
    effect: (effect: () => unknown) => effect(),
    inject: () => {},
    locale: {
      register: (_ns: string, dictionaries: Record<string, Record<string, string>>) => {
        Object.assign(localeDictionaries, dictionaries)
        return () => {}
      },
      bind: () => translate(localeDictionaries[locale] ?? {}),
    },
    connection: {
      rpc: {
        call: async (
          _channel: string,
          endpoint: string,
          payload: { args: { visible?: string[]; disabled?: string[] } },
        ) => {
          if (endpoint === 'progressiveTools/setTools') {
            const visible = payload.args.visible ?? []
            const disabled = payload.args.disabled ?? []
            writes.push({ visible, disabled })
            if (saveError !== undefined) {
              if (commitOnError) {
                served.patterns = visible
                served.disabled = disabled
                served.tools = served.tools.map(tool => tool.fixed ? tool : {
                  ...tool,
                  enabled: visible.includes(tool.name) && !disabled.includes(tool.name),
                  disabled: disabled.includes(tool.name),
                })
              }
              throw new Error(saveError)
            }
            return { ok: true, value: { saved: true, patterns: visible, disabled } }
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

async function renderPage(
  registration: { options: Record<string, unknown>; component: (props: unknown) => unknown },
  runtime: Runtime,
  openPending = true,
) {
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
  if (openPending) {
    const toggle = findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]
    if (toggle?.props['aria-expanded'] === false) {
      ;(toggle.props.onClick as () => void)()
      runtime.reset()
      tree = registration.component(props)
    }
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

function stateControls(tree: unknown): Node[] {
  return findAll(tree, node => node.type === 'div' && node.props.className === 'dpt-states')
}

function controlOf(tree: unknown, name: string): Node | undefined {
  return findAll(tree, node => node.props['data-tool'] === name)[0]
}

function stateOf(tree: unknown, name: string): unknown {
  const control = controlOf(tree, name)
  if (control === undefined) return undefined
  const checked = findAll(control, node => node.props.role === 'radio' && node.props['aria-checked'] === true)[0]
  return checked?.props['data-state']
}

function clickState(tree: unknown, name: string, state: string): void {
  const control = controlOf(tree, name)
  if (control === undefined) throw new Error(`state control for ${name} missing`)
  const button = findAll(control, node => node.props['data-state'] === state)[0]
  if (button === undefined) throw new Error(`state ${state} for ${name} missing`)
  ;(button.props.onClick as () => void)()
}

function headingsOf(tree: unknown): string[] {
  return findAll(tree, node =>
    node.props.className === 'dpt-section-heading' || node.props.className === 'dpt-catalog-heading').map(node => {
    const title = findAll(node, child => child.props.className === 'dpt-catalog-title')[0]
    const count = findAll(node, child => child.props.className === 'dpt-catalog-number')[0]
    if (title !== undefined && count !== undefined) {
      return `${texts(title).join('')} ${texts(count).join('')}`
    }
    return texts(node).join('')
  })
}

function sectionCountsOf(tree: unknown): string[] {
  return findAll(tree, node =>
    node.props.className === 'dpt-section-count' || node.props.className === 'dpt-catalog-number')
    .map(node => texts(node).join(''))
}

function overviewItemsOf(tree: unknown): string[] {
  const overview = findAll(tree, node => node.props.className === 'dpt-overview')[0]
  if (overview === undefined) throw new Error('overview missing')
  return findAll(overview, node => node.props.className === 'dpt-overview-item').map(node => texts(node).join(''))
}

describe('management page client', () => {
  it('registers on the bundle configuration slot with the package key', () => {
    const { module, registration } = setupPage()
    expect(module.inject).toEqual(['slots', 'locale', 'connection'])
    expect(registration.options.name).toBe('plugins.bundle.config')
    expect(registration.options.key).toBe(PACKAGE)
    expect(registration.options.locale).toBe('progressiveTools')
  })

  it('describes native-call calls and the dispatcher fallback in both locales', async () => {
    for (const locale of ['en', 'zh'] as const) {
      const { registration, runtime } = setupPage({}, undefined, false, locale)
      const tree = await renderPage(registration, runtime)
      const description = findAll(tree, node => node.props.className === 'dpt-description')
        .map(node => texts(node).join(''))
        .join(' ')
      expect(description).toContain('native-call')
      expect(description).toContain('stable-proxy')
      expect(description).toContain('tool_dispatch')
    }
  })

  it('splits tools into enabled, deferred, and disabled groups', async () => {
    const { registration, runtime } = setupPage()
    let tree = await renderPage(registration, runtime)
    expect(headingsOf(tree)).toEqual(['Enabled 2', 'Deferred catalog 1', 'Disabled 0'])
    expect(sectionCountsOf(tree)).toEqual(['2', '1', '0'])
    expect(overviewItemsOf(tree)).toEqual(['Enabled 2', 'Deferred 1', 'Disabled 0'])
    const catalog = findAll(tree, node => node.props.className === 'dpt-catalog')[0]
    expect(catalog).toBeDefined()
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-title')[0] ?? {}).join('')).toBe('Deferred catalog')
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-description')[0] ?? {}).join(''))
      .toBe('Kept out of each request; found and called on demand')
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-unit')[0] ?? {}).join('')).toBe('tool')
    const toggle = findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-toggle')[0]
    const description = findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-description')[0]
    expect(toggle?.props['aria-describedby']).toBe(description?.props.id)
    expect(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-ruler-group')).toHaveLength(1)
    expect(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-ruler-tick')).toHaveLength(1)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]?.props['aria-label'])
      .toBe('Collapse Deferred catalog (1)')
    const overview = findAll(tree, node => node.props.className === 'dpt-overview')[0]
    const track = findAll(overview ?? {}, node => node.props.className === 'dpt-overview-track')[0]
    expect(findAll(track ?? {}, node => node.props['data-state'] !== undefined).map(node => node.props['data-state']))
      .toEqual(['enabled', 'pending'])
    tree = expandAllGroups(registration, runtime, tree)
    expect(stateControls(tree).map(node => node.props['data-tool'])).toEqual([
      'tool_search',
      'read',
      'bash',
    ])
    expect(stateOf(tree, 'tool_search')).toBe('enabled')
    expect(stateOf(tree, 'read')).toBe('enabled')
    expect(stateOf(tree, 'bash')).toBe('pending')
    const search = controlOf(tree, 'tool_search')
    expect(search?.props['aria-label']).toBe('Set the state of tool_search')
    expect(findAll(search, node => node.props.disabled === true)).toHaveLength(3)
    const deferred = findAll(controlOf(tree, 'bash') ?? {}, node =>
      node.props.role === 'radio' && node.props['data-state'] === 'pending')[0]
    expect(texts(deferred ?? {}).join('')).toBe('Deferred')
  })

  it('starts with the deferred catalog collapsed', async () => {
    const { registration, runtime } = setupPage()
    const tree = await renderPage(registration, runtime, false)
    const toggle = findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]
    expect(toggle?.props['aria-expanded']).toBe(false)
    expect(toggle?.props['aria-label']).toBe('Expand Deferred catalog (1)')
    const catalog = findAll(tree, node => node.props.className === 'dpt-catalog')[0]
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-title')[0] ?? {}).join(''))
      .toBe('Deferred catalog')
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-number')[0] ?? {}).join('')).toBe('1')
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-unit')[0] ?? {}).join('')).toBe('tool')
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-description')[0] ?? {}).join(''))
      .toBe('Kept out of each request; found and called on demand')
    expect(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-ruler-tick')).toHaveLength(1)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-body')).toHaveLength(0)
    expect(findAll(tree, node => node.props['aria-controls'] === 'dpt-pending-tools')).toHaveLength(0)
    expect(groupToggles(tree)).toHaveLength(0)
    expect(findAll(tree, node => node.props.className === 'dpt-section-toggle').map(node => node.props['aria-expanded']))
      .toEqual([true])
    expect(findAll(tree, node => node.props['aria-controls'] === 'dpt-disabled-tools')).toHaveLength(0)
    expect(texts(tree).join(' ')).not.toContain('Tool count:')
  })

  it('keeps page rows at content height', () => {
    const css = readFileSync(new URL('../src/ui/styles/styles.css', import.meta.url), 'utf8')
    const root = css.match(/\.dpt-root\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(root).toMatch(/grid-auto-rows:\s*max-content;/)
  })

  it('hides disabled tool descriptions', () => {
    const css = readFileSync(new URL('../src/ui/styles/styles.css', import.meta.url), 'utf8')
    expect(css).toMatch(/\.dpt-section\[data-tone='disabled'\]\s+\.dpt-row-meta\s*\{[^}]*display:\s*none;/)
  })

  it('matches the catalog disclosure direction and reduced-motion handling to the other toggles', () => {
    const css = readFileSync(new URL('../src/ui/styles/styles.css', import.meta.url), 'utf8')
    expect(css).toMatch(/\.dpt-catalog-chevron svg\s*\{[^}]*transform:\s*rotate\(0\);/)
    expect(css).toMatch(/\.dpt-catalog-toggle\[aria-expanded='true'\]\s+\.dpt-catalog-chevron svg\s*\{[^}]*transform:\s*rotate\(90deg\);/)
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.dpt-catalog-chevron svg/s)
  })

  it('keeps the disabled section inside the deferred catalog', async () => {
    const { registration, runtime } = setupPage()
    const tree = await renderPage(registration, runtime)
    const catalog = findAll(tree, node => node.props.className === 'dpt-catalog')[0]
    const body = findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-body')[0]
    expect(body).toBeDefined()
    expect(findAll(body ?? {}, node => node.props['aria-controls'] === 'dpt-disabled-tools')).toHaveLength(1)
    expect(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-heading')[0]?.type).toBe('h4')
    expect(findAll(body ?? {}, node => node.props.className === 'dpt-section-heading')[0]?.type).toBe('h5')
  })

  it('groups built-in tools by function and plugin tools by plugin', async () => {
    const tool = (name: string, enabled = false) => ({ name, description: `${name} fixture`, fixed: false, fixedReason: null, enabled, disabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'tool_search', description: 'Finds tools.', fixed: true, fixedReason: 'plugin', enabled: true, disabled: false },
        { name: 'read', description: 'Reads files.', fixed: false, fixedReason: null, enabled: true, disabled: false },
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
    const sources = findAll(tree, node => node.props.className === 'dpt-source-title').map(node => texts(node).join(''))
    expect(sources).toEqual(['DSH built-in', 'Plugins'])
    const rulerGroups = findAll(tree, node => node.props.className === 'dpt-catalog-ruler-group')
    expect(rulerGroups.map(group =>
      findAll(group, node => node.props.className === 'dpt-catalog-ruler-tick').length))
      .toEqual([2, 1, 2, 1, 1, 1])
    expect(texts(tree).join(' ')).not.toContain('grouped by function')
    const groups = findAll(tree, node => node.type === 'h6').map(node => texts(node).join(''))
    expect(groups).toEqual([
      'Files & directories 2',
      'Shell & terminal 1',
      'Web 2',
      'IDE Bridge 1',
      'Task Board 1',
      'Web Search Extend 1',
    ])
    const expanded = expandAllGroups(registration, runtime, tree)
    expect(stateControls(expanded).map(node => node.props['data-tool'])).toEqual([
      'tool_search',
      'read',
      'glob',
      'grep',
      'job_list',
      'web_fetch',
      'web_search',
      'ide_lsp',
      'task_board_list',
      'web_crawl',
    ])
  })

  it('classifies host tools beyond the base surface as built-in', async () => {
    const tool = (name: string) => ({ name, description: `${name} fixture`, fixed: false, fixedReason: null, enabled: false, disabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'read', description: 'Reads files.', fixed: false, fixedReason: null, enabled: true, disabled: false },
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
      'Files & directories 2',
      'Shell & terminal 2',
      'Agents & collaboration 2',
      'Sessions & history 2',
      'Workflow & automation 1',
      'Interaction & display 2',
      'Tools & skills 4',
      'Acme 1',
      'IDE Bridge 1',
      'Web & X Search 2',
    ])
  })

  it('keeps generic verb prefixes in their two-token family', async () => {
    const tool = (name: string) => ({ name, description: `${name} fixture`, fixed: false, fixedReason: null, enabled: false, disabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'read', description: 'Reads files.', fixed: false, fixedReason: null, enabled: true, disabled: false },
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
    expect(groups).toEqual(['Get Config 1', 'Get User 2', 'List Issues 1', 'Other plugins 1'])
    const expanded = expandAllGroups(registration, runtime, tree)
    expect(stateControls(expanded).map(node => node.props['data-tool'])).toEqual([
      'read',
      'get_config',
      'get_user',
      'get_user_detail',
      'list_issues',
      'mystery',
    ])
  })

  it('renders plugin group titles in the active locale', async () => {
    const tool = (name: string) => ({ name, description: `${name} fixture`, fixed: false, fixedReason: null, enabled: false, disabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'read', description: 'Reads files.', fixed: false, fixedReason: null, enabled: true, disabled: false },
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
    expect(groups).toEqual(['Acme 1', 'IDE 桥接 1', '任务看板 1', '网页与 X 搜索 2', '其他插件 1'])
  })

  it('keeps pending tools actionable when an older host omits group metadata', async () => {
    const { registration, runtime } = setupPage({}, undefined, false, 'en', true)
    let tree = await renderPage(registration, runtime)
    expect(headingsOf(tree)).toEqual(['Enabled 2', 'Deferred catalog 1', 'Disabled 0'])
    tree = expandAllGroups(registration, runtime, tree)
    expect(stateControls(tree).map(node => node.props['data-tool'])).toEqual([
      'tool_search',
      'read',
      'bash',
    ])
    expect(findAll(tree, node => node.type === 'h6').map(node => texts(node).join('')))
      .toEqual(['Other plugins 1'])
  })

  it('renders empty sections without groups', async () => {
    const { registration, runtime } = setupPage({ tools: [], patterns: [], disabled: [] })
    const tree = await renderPage(registration, runtime)
    expect(findAll(tree, node => node.type === 'h6')).toHaveLength(0)
    expect(overviewItemsOf(tree)).toEqual(['Enabled 0', 'Deferred 0', 'Disabled 0'])
    const track = findAll(tree, node => node.props.className === 'dpt-overview-track')[0]
    expect(track).toBeDefined()
    expect(findAll(track ?? {}, node => node.props['data-state'] !== undefined)).toHaveLength(0)
    const text = texts(tree).join(' ')
    expect(text).toContain('No tools are enabled.')
    expect(text).toContain('No tools are deferred.')
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-ruler-group')).toHaveLength(0)
    expect(text).toContain('No tools are disabled.')
  })

  it('keeps an unknown plugin family together', async () => {
    const tool = (name: string) => ({ name, description: `${name} fixture`, fixed: false, fixedReason: null, enabled: false, disabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'read', description: 'Reads files.', fixed: false, fixedReason: null, enabled: true, disabled: false },
        tool('acme_deploy'),
        tool('acme_rollback'),
        tool('mystery'),
      ],
      patterns: ['read'],
    })
    const tree = await renderPage(registration, runtime)
    const groups = findAll(tree, node => node.type === 'h6').map(node => texts(node).join(''))
    expect(groups).toEqual(['Acme 2', 'Other plugins 1'])
    const expanded = expandAllGroups(registration, runtime, tree)
    expect(stateControls(expanded).map(node => node.props['data-tool'])).toEqual([
      'read',
      'acme_deploy',
      'acme_rollback',
      'mystery',
    ])
  })

  it('expands and collapses each section and pending group', async () => {
    const { registration, runtime } = setupPage()
    let tree = await renderPage(registration, runtime, false)
    const heading = (id: string) => {
      const index = id === 'dpt-enabled-tools' ? 0 : id === 'dpt-pending-tools' ? 1 : 2
      const toggle = findAll(tree, node =>
        node.props.className === 'dpt-section-toggle' || node.props.className === 'dpt-catalog-toggle')[index]
      if (toggle === undefined) throw new Error(`${id} toggle missing`)
      return toggle
    }
    expect(heading('dpt-enabled-tools').props['aria-expanded']).toBe(true)
    expect(heading('dpt-enabled-tools').props['aria-controls']).toBe('dpt-enabled-tools')
    expect(heading('dpt-pending-tools').props['aria-expanded']).toBe(false)
    expect(heading('dpt-pending-tools').props['aria-controls']).toBeUndefined()
    expect(findAll(tree, node => node.props['aria-controls'] === 'dpt-disabled-tools')).toHaveLength(0)
    expect(groupToggles(tree)).toHaveLength(0)
    expect(stateControls(tree).map(node => node.props['data-tool'])).toEqual(['tool_search', 'read'])

    ;(heading('dpt-pending-tools').props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(heading('dpt-pending-tools').props['aria-expanded']).toBe(true)
    expect(heading('dpt-pending-tools').props['aria-controls']).toBe('dpt-pending-tools')
    expect(heading('dpt-disabled-tools').props['aria-expanded']).toBe(true)
    expect(heading('dpt-disabled-tools').props['aria-controls']).toBe('dpt-disabled-tools')
    expect(groupToggles(tree)).toHaveLength(1)
    expect(groupToggles(tree)[0]?.props['aria-expanded']).toBe(false)
    expect(stateControls(tree).map(node => node.props['data-tool'])).toEqual(['tool_search', 'read'])

    ;(heading('dpt-disabled-tools').props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(heading('dpt-disabled-tools').props['aria-expanded']).toBe(false)
    expect(findAll(tree, node => node.props['aria-controls'] === 'dpt-disabled-tools')).toHaveLength(0)
    ;(heading('dpt-disabled-tools').props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(heading('dpt-disabled-tools').props['aria-expanded']).toBe(true)

    ;(heading('dpt-enabled-tools').props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(heading('dpt-enabled-tools').props['aria-expanded']).toBe(false)
    expect(findAll(tree, node => node.props['aria-controls'] === 'dpt-enabled-tools')).toHaveLength(0)
    expect(stateControls(tree)).toHaveLength(0)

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
    expect(stateControls(tree)).toHaveLength(0)

    const onlyGroup = groups[0]
    if (onlyGroup === undefined) throw new Error('pending group missing')
    ;(onlyGroup.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(groupToggles(tree)[0]?.props['aria-expanded']).toBe(true)
    expect(stateControls(tree).map(node => node.props['data-tool'])).toEqual(['bash'])
    expect(stateOf(tree, 'bash')).toBe('pending')

    const reopened = groupToggles(tree)[0]
    if (reopened === undefined) throw new Error('pending group missing')
    ;(reopened.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(groupToggles(tree)[0]?.props['aria-expanded']).toBe(false)
    expect(stateControls(tree)).toHaveLength(0)
  })

  it('toggles pending subgroups independently and keeps them collapsed by default', async () => {
    const tool = (name: string) => ({ name, description: `${name} fixture`, fixed: false, fixedReason: null, enabled: false, disabled: false })
    const { registration, runtime } = setupPage({
      tools: [
        { name: 'read', description: 'Reads files.', fixed: false, fixedReason: null, enabled: true, disabled: false },
        tool('glob'),
        tool('grep'),
        tool('job_list'),
      ],
      patterns: ['read'],
    })
    let tree = await renderPage(registration, runtime)
    let groups = groupToggles(tree)
    expect(groups.map(node => texts(node).join(''))).toEqual(['Files & directories 2', 'Shell & terminal 1'])
    expect(groups.every(node => node.props['aria-expanded'] === false)).toBe(true)
    expect(stateControls(tree)).toHaveLength(1)

    const files = groups[0]
    if (files === undefined) throw new Error('files group missing')
    ;(files.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    groups = groupToggles(tree)
    expect(groups[0]?.props['aria-expanded']).toBe(true)
    expect(groups[1]?.props['aria-expanded']).toBe(false)
    expect(stateControls(tree).map(node => node.props['data-tool'])).toEqual(['read', 'glob', 'grep'])

    const shell = groups[1]
    if (shell === undefined) throw new Error('shell group missing')
    ;(shell.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    groups = groupToggles(tree)
    expect(groups[0]?.props['aria-expanded']).toBe(true)
    expect(groups[1]?.props['aria-expanded']).toBe(true)
    expect(stateControls(tree).map(node => node.props['data-tool'])).toEqual(['read', 'glob', 'grep', 'job_list'])
  })

  it('locks the controls when autoload supplies the surface', async () => {
    const { registration, runtime } = setupPage({
      autoload: true,
      tools: catalog.tools.map(tool => ({ ...tool, enabled: true })),
    })
    const tree = await renderPage(registration, runtime)
    const controls = stateControls(tree)
    expect(controls).toHaveLength(3)
    expect(controls.every(control => findAll(control, node => node.props.disabled === true).length === 3)).toBe(true)
    expect(texts(tree).join(' ')).toContain('autoloadMaxTools')
  })

  it('writes an explicit visibility list when a tool is turned off', async () => {
    const { registration, runtime, writes } = setupPage()
    const tree = await renderPage(registration, runtime)
    clickState(tree, 'read', 'pending')
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(writes).toEqual([{ visible: [], disabled: [] }])
  })

  it('adds a tool back to the visibility list', async () => {
    const { registration, runtime, writes } = setupPage()
    const tree = expandAllGroups(registration, runtime, await renderPage(registration, runtime))
    clickState(tree, 'bash', 'enabled')
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(writes).toEqual([{ visible: ['read', 'bash'], disabled: [] }])
  })

  it('saves without a transient status line', async () => {
    const { registration, runtime, writes } = setupPage()
    const tree = await renderPage(registration, runtime)
    clickState(tree, 'read', 'pending')
    expect(findAll(renderAgain(registration, runtime), node => node.props.role === 'status')).toHaveLength(0)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(findAll(renderAgain(registration, runtime), node => node.props.role === 'status')).toHaveLength(0)
    expect(writes).toEqual([{ visible: [], disabled: [] }])
  })

  it('moves a tool to the disabled group and back to pending', async () => {
    const { registration, runtime, writes } = setupPage()
    let tree = expandAllGroups(registration, runtime, await renderPage(registration, runtime))
    clickState(tree, 'bash', 'disabled')
    await new Promise(resolve => setTimeout(resolve, 300))
    tree = renderAgain(registration, runtime)
    expect(headingsOf(tree)).toEqual(['Enabled 2', 'Deferred catalog 0', 'Disabled 1'])
    expect(stateOf(tree, 'bash')).toBe('disabled')
    expect(writes).toEqual([{ visible: ['read'], disabled: ['bash'] }])

    clickState(tree, 'bash', 'pending')
    await new Promise(resolve => setTimeout(resolve, 300))
    tree = renderAgain(registration, runtime)
    expect(stateOf(tree, 'bash')).toBe('pending')
    expect(writes[1]).toEqual({ visible: ['read'], disabled: [] })
  })

  it('does not let a wildcard resurrect a disabled tool', async () => {
    const { registration, runtime, writes } = setupPage({ patterns: ['*'] })
    let tree = await renderPage(registration, runtime)
    expect(headingsOf(tree)).toEqual(['Enabled 3', 'Deferred catalog 0', 'Disabled 0'])
    clickState(tree, 'bash', 'disabled')
    await new Promise(resolve => setTimeout(resolve, 300))
    tree = renderAgain(registration, runtime)
    expect(stateOf(tree, 'bash')).toBe('disabled')
    expect(writes[0]).toEqual({ visible: ['read'], disabled: ['bash'] })

    clickState(tree, 'bash', 'pending')
    await new Promise(resolve => setTimeout(resolve, 300))
    tree = expandAllGroups(registration, runtime, renderAgain(registration, runtime))
    expect(stateOf(tree, 'bash')).toBe('pending')
    expect(writes[1]).toEqual({ visible: ['read'], disabled: [] })
  })

  it('labels fixed rows with their reason and never enables their control', async () => {
    const { registration, runtime } = setupPage({
      tools: [
        ...catalog.tools,
        { name: 'own_tool', description: 'Agent-scope tool.', fixed: true, fixedReason: 'agent-scope', enabled: true, disabled: false },
      ],
    })
    const tree = await renderPage(registration, runtime)
    const chips = findAll(tree, node => node.props.className === 'dpt-chip').map(node => texts(node).join(''))
    expect(chips).toEqual(['Agent scope', 'Plugin-fixed'])
    const own = controlOf(tree, 'own_tool')
    expect(stateOf(tree, 'own_tool')).toBe('enabled')
    expect(findAll(own, node => node.props.disabled === true)).toHaveLength(3)
    expect(own?.props.title).toContain('agent')
  })

  it('uses a roving tab stop on the state controls', async () => {
    const { registration, runtime } = setupPage()
    const tree = expandAllGroups(registration, runtime, await renderPage(registration, runtime))
    const tabs = (name: string): unknown[] => {
      const control = controlOf(tree, name)
      if (control === undefined) throw new Error(`state control for ${name} missing`)
      return findAll(control, node => node.props.role === 'radio').map(node => node.props.tabIndex)
    }
    expect(tabs('read')).toEqual([0, -1, -1])
    expect(tabs('bash')).toEqual([-1, 0, -1])
  })

  it('selects the next state with an arrow key', async () => {
    const { registration, runtime, writes } = setupPage()
    let tree = expandAllGroups(registration, runtime, await renderPage(registration, runtime))
    const control = controlOf(tree, 'bash')
    if (control === undefined) throw new Error('state control for bash missing')
    const pending = findAll(control, node =>
      node.props.role === 'radio' && node.props['aria-checked'] === true)[0]
    if (pending === undefined) throw new Error('checked state missing')
    const focused: unknown[] = []
    const handler = pending.props.onKeyDown
    if (typeof handler !== 'function') throw new Error('keydown handler missing')
    ;(handler as (event: unknown) => void)({
      key: 'ArrowRight',
      preventDefault: () => {},
      currentTarget: {
        parentElement: {
          querySelector: () => ({ focus: () => focused.push(true) }),
        },
      },
    })
    await new Promise(resolve => setTimeout(resolve, 300))
    tree = renderAgain(registration, runtime)
    expect(stateOf(tree, 'bash')).toBe('disabled')
    expect(focused).toHaveLength(1)
    expect(writes[0]).toEqual({ visible: ['read'], disabled: ['bash'] })
  })

  it('rolls a refused disable back to the pending group', async () => {
    const { registration, runtime, writes } = setupPage({}, 'profile is read-only')
    const tree = expandAllGroups(registration, runtime, await renderPage(registration, runtime))
    clickState(tree, 'bash', 'disabled')
    await new Promise(resolve => setTimeout(resolve, 900))
    runtime.reset()
    const next = registration.component({ ...(registration.options.inject as () => Record<string, unknown>)(), view: 'page' })
    expect(findAll(next, node => node.props.role === 'alert')).toHaveLength(1)
    const expanded = expandAllGroups(registration, runtime, next)
    expect(stateOf(expanded, 'bash')).toBe('pending')
    expect(headingsOf(next)).toEqual(['Enabled 2', 'Deferred catalog 1', 'Disabled 0'])
    expect(writes[0]).toEqual({ visible: ['read'], disabled: ['bash'] })
  })

  it('reverts and reports a refused save', async () => {
    const { registration, runtime } = setupPage({}, 'profile is read-only')
    const tree = await renderPage(registration, runtime)
    clickState(tree, 'read', 'pending')
    await new Promise(resolve => setTimeout(resolve, 900))
    runtime.reset()
    const next = registration.component({ ...(registration.options.inject as () => Record<string, unknown>)(), view: 'page' })
    const alert = findAll(next, node => node.props.role === 'alert')
    expect(alert).toHaveLength(1)
    expect(texts(alert[0]).join('')).toBe('profile is read-only')
    const expanded = expandAllGroups(registration, runtime, next)
    expect(stateOf(expanded, 'tool_search')).toBe('enabled')
    expect(stateOf(expanded, 'read')).toBe('enabled')
    expect(stateOf(expanded, 'bash')).toBe('pending')
  })

  it('keeps the flip when the answer is lost but the write landed', async () => {
    const { registration, runtime } = setupPage({}, 'connection reset', true)
    const tree = expandAllGroups(registration, runtime, await renderPage(registration, runtime))
    clickState(tree, 'bash', 'enabled')
    await new Promise(resolve => setTimeout(resolve, 1600))
    runtime.reset()
    const next = registration.component({ ...(registration.options.inject as () => Record<string, unknown>)(), view: 'page' })
    expect(findAll(next, node => node.props.role === 'alert')).toHaveLength(0)
    const expanded = expandAllGroups(registration, runtime, next)
    expect(stateOf(expanded, 'tool_search')).toBe('enabled')
    expect(stateOf(expanded, 'read')).toBe('enabled')
    expect(stateOf(expanded, 'bash')).toBe('enabled')
  })

  it('moves a toggled tool between the groups without remounting', async () => {
    const { registration, runtime } = setupPage()
    let tree = await renderPage(registration, runtime)
    clickState(tree, 'read', 'pending')
    tree = renderAgain(registration, runtime)
    expect(headingsOf(tree)).toEqual(['Enabled 1', 'Deferred catalog 2', 'Disabled 0'])
    const groups = findAll(tree, node => node.type === 'h6').map(node => texts(node).join(''))
    expect(groups).toEqual(['Files & directories 1', 'Shell & terminal 1'])
  })

  it('does not resurrect a tool moved to the pending state', async () => {
    const { registration, runtime, writes } = setupPage()
    let tree = await renderPage(registration, runtime)
    clickState(tree, 'read', 'pending')
    await new Promise(resolve => setTimeout(resolve, 300))
    tree = expandAllGroups(registration, runtime, renderAgain(registration, runtime))
    clickState(tree, 'bash', 'enabled')
    await new Promise(resolve => setTimeout(resolve, 40))
    expect(writes).toEqual([
      { visible: [], disabled: [] },
      { visible: ['bash'], disabled: [] },
    ])
  })

  it('filters the sections with the search ranking without changing states', async () => {
    const { registration, runtime, writes } = setupPage()
    let tree = await renderPage(registration, runtime)
    const input = findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (input === undefined) throw new Error('search input missing')
    ;(input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'commands' } })
    tree = renderAgain(registration, runtime)
    expect(headingsOf(tree)).toEqual(['Enabled 0', 'Deferred catalog 1', 'Disabled 0'])
    expect(controlOf(tree, 'bash')).toBeDefined()
    expect(controlOf(tree, 'read')).toBeUndefined()
    expect(controlOf(tree, 'tool_search')).toBeUndefined()
    expect(stateOf(tree, 'bash')).toBe('pending')
    expect(writes).toHaveLength(0)
  })

  it('shows an empty message when no tool matches the query', async () => {
    const { registration, runtime } = setupPage()
    let tree = await renderPage(registration, runtime)
    const input = findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (input === undefined) throw new Error('search input missing')
    ;(input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'zzzz' } })
    tree = renderAgain(registration, runtime)
    expect(texts(tree).join('')).toContain('No matching tools.')
    expect(stateControls(tree)).toHaveLength(0)
    expect(headingsOf(tree)).toHaveLength(0)
  })

  it('clears the search from the field control', async () => {
    const { registration, runtime } = setupPage()
    let tree = await renderPage(registration, runtime)
    expect(findAll(tree, node => node.type === 'button' && node.props.className === 'dpt-search-clear')).toHaveLength(0)
    const input = findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (input === undefined) throw new Error('search input missing')
    ;(input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'commands' } })
    tree = renderAgain(registration, runtime)
    const clear = findAll(tree, node => node.type === 'button' && node.props.className === 'dpt-search-clear')[0]
    if (clear === undefined) throw new Error('search clear button missing')
    ;(clear.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    const cleared = findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    expect(cleared?.props.value).toBe('')
    expect(findAll(tree, node => node.type === 'button' && node.props.className === 'dpt-search-clear')).toHaveLength(0)
    expect(headingsOf(tree)).toEqual(['Enabled 2', 'Deferred catalog 1', 'Disabled 0'])
  })

  it('locks search results open and restores the collapsed catalog after clearing', async () => {
    const { registration, runtime } = setupPage()
    let tree = await renderPage(registration, runtime, false)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]?.props['aria-expanded']).toBe(false)
    const input = findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (input === undefined) throw new Error('search input missing')
    ;(input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'commands' } })
    tree = renderAgain(registration, runtime)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]?.props['aria-expanded']).toBe(true)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-body')).toHaveLength(1)
    for (const className of ['dpt-catalog-toggle', 'dpt-section-toggle', 'dpt-group-toggle']) {
      const toggles = findAll(tree, node => node.props.className === className)
      expect(toggles.length).toBeGreaterThan(0)
      expect(toggles.every(node => node.props.disabled === true)).toBe(true)
    }
    const clear = findAll(tree, node => node.type === 'button' && node.props.className === 'dpt-search-clear')[0]
    if (clear === undefined) throw new Error('search clear button missing')
    ;(clear.props.onClick as () => void)()
    tree = renderAgain(registration, runtime)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]?.props['aria-expanded']).toBe(false)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]?.props.disabled).not.toBe(true)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-body')).toHaveLength(0)
  })

  it('orders multi-hit results by the search ranking', async () => {
    const tools = [
      { name: 'bash', description: 'Runs shell commands.', fixed: false, fixedReason: null, enabled: false, disabled: false },
      { name: 'terminal_send', description: 'Sends commands to a running terminal.', fixed: false, fixedReason: null, enabled: false, disabled: false },
      { name: 'read', description: 'Reads files.', fixed: false, fixedReason: null, enabled: true, disabled: false },
      { name: 'tool_search', description: 'Finds tools.', fixed: true, fixedReason: 'plugin', enabled: true, disabled: false },
    ]
    const { registration, runtime } = setupPage({ tools })
    let tree = await renderPage(registration, runtime)
    const input = findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (input === undefined) throw new Error('search input missing')
    ;(input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'commands' } })
    tree = renderAgain(registration, runtime)
    const config = resolveConfig({})
    const expected = searchTools(
      buildCatalog(
        tools.map(tool => ({ name: tool.name, description: tool.description, parameters: {} })),
        config.groups,
        config.charactersPerToken,
      ),
      'commands',
      Number.MAX_SAFE_INTEGER,
    ).map(match => match.name)
    expect(expected.length).toBeGreaterThanOrEqual(2)
    const rows = findAll(tree, node => node.props.className === 'dpt-row')
      .map(row => texts(findAll(row, node => node.props.className === 'dpt-row-name-text')[0] ?? {}).join(''))
    expect(rows).toEqual(expected)
  })

  it('keeps a fixed tool visible when it matches the query', async () => {
    const { registration, runtime } = setupPage()
    let tree = await renderPage(registration, runtime)
    const input = findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (input === undefined) throw new Error('search input missing')
    ;(input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'finds' } })
    tree = renderAgain(registration, runtime)
    expect(headingsOf(tree)).toEqual(['Enabled 1', 'Deferred catalog 0', 'Disabled 0'])
    expect(controlOf(tree, 'tool_search')).toBeDefined()
    expect(controlOf(tree, 'bash')).toBeUndefined()
    expect(controlOf(tree, 'read')).toBeUndefined()
  })

  it('renders the search field and filters in the configured locale', async () => {
    const { registration, runtime } = setupPage({}, undefined, false, 'zh')
    let tree = await renderPage(registration, runtime)
    const input = findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (input === undefined) throw new Error('search input missing')
    expect(input.props['aria-label']).toBe('搜索工具')
    expect(input.props.placeholder).toBe('搜索工具名称或功能')
    ;(input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'commands' } })
    tree = renderAgain(registration, runtime)
    expect(headingsOf(tree)).toEqual(['已启用 0', '按需目录 1', '已禁用 0'])
    expect(controlOf(tree, 'bash')).toBeDefined()
  })

  it('hides the search field when an older host omits the search index', async () => {
    const { registration, runtime } = setupPage({}, undefined, false, 'en', true)
    let tree = await renderPage(registration, runtime)
    expect(findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')).toHaveLength(0)
    expect(headingsOf(tree)).toEqual(['Enabled 2', 'Deferred catalog 1', 'Disabled 0'])
    expect(overviewItemsOf(tree)).toEqual(['Enabled 2', 'Deferred 1', 'Disabled 0'])
    tree = expandAllGroups(registration, runtime, tree)
    expect(controlOf(tree, 'bash')).toBeDefined()
    expect(controlOf(tree, 'read')).toBeDefined()
    expect(controlOf(tree, 'tool_search')).toBeDefined()
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]?.props.disabled).not.toBe(true)
    expect(findAll(tree, node => node.props.className === 'dpt-section-toggle').every(node => node.props.disabled !== true)).toBe(true)
  })
})

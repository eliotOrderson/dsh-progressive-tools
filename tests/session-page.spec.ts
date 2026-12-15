import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { buildCatalog } from '../src/catalog/build.js'
import { resolveConfig } from '../src/config/resolve.js'
import { classifyTools } from '../src/shared/classify.js'
import { indexFromCatalog } from '../src/shared/search-catalog.js'
import { withSessionTool } from '../src/shared/session.js'

const SOURCE = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const PACKAGE = '@mr.robot/dsh-progressive-tools'
const PROJECTION_KEY = 'progressiveToolOverrides'

interface Node {
  readonly type: unknown
  readonly props: Record<string, unknown>
  readonly children: readonly unknown[]
}

function createHooksRuntime() {
  const hooks: Record<string, unknown>[] = []
  let cursor = 0
  let pending: { index: number; effect: () => unknown; deps: readonly unknown[] | undefined }[] = []
  const changed = (previous: readonly unknown[] | undefined, next: readonly unknown[] | undefined): boolean => {
    if (previous === undefined || next === undefined) return true
    if (previous.length !== next.length) return true
    return next.some((value, index) => !Object.is(value, previous[index]))
  }
  const React = {
    Fragment: 'Fragment',
    createElement: (type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): Node => ({
      type,
      props: props ?? {},
      children,
    }),
    useState(initial: unknown) {
      const at = cursor++
      if (!(at in hooks)) hooks[at] = { value: typeof initial === 'function' ? (initial as () => unknown)() : initial }
      const hook = hooks[at]!
      return [hook.value, (next: unknown) => {
        hook.value = typeof next === 'function' ? (next as (value: unknown) => unknown)(hook.value) : next
      }]
    },
    useEffect(effect: () => unknown, deps?: readonly unknown[]) {
      const at = cursor++
      const previous = hooks[at] as { deps?: readonly unknown[] } | undefined
      if (previous === undefined || changed(previous.deps, deps)) pending.push({ index: at, effect, deps })
    },
    useMemo(factory: () => unknown, deps?: readonly unknown[]) {
      const at = cursor++
      const previous = hooks[at] as { value?: unknown; deps?: readonly unknown[] } | undefined
      if (previous === undefined || changed(previous.deps, deps)) {
        hooks[at] = { value: factory(), ...deps === undefined ? {} : { deps } }
      }
      return (hooks[at] as { value: unknown }).value
    },
    useRef(initial: unknown) {
      const at = cursor++
      if (!(at in hooks)) hooks[at] = { current: initial }
      return hooks[at]
    },
  }
  function render(component: (props: Record<string, unknown>) => unknown, props: Record<string, unknown>) {
    cursor = 0
    pending = []
    const tree = component(props)
    const scheduled = pending
    pending = []
    for (const entry of scheduled) {
      const previous = hooks[entry.index] as { cleanup?: () => void } | undefined
      previous?.cleanup?.()
      const cleanup = entry.effect()
      hooks[entry.index] = {
        deps: entry.deps,
        cleanup: typeof cleanup === 'function' ? cleanup : undefined,
      }
    }
    return tree
  }
  return { React, render }
}

function loadModule(runtime: ReturnType<typeof createHooksRuntime>) {
  let factory: ((require: (id: string) => unknown) => { inject: string[]; apply(ctx: unknown): void }) | undefined
  const window = {
    __ModuleLoader__: {
      load: (entry: { id: string; factory: typeof factory }) => { factory = entry.factory },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  }
  const sandbox = {
    window,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  }
  runInNewContext(SOURCE, sandbox)
  if (factory === undefined) throw new Error('client bundle did not register a factory')
  return factory(id => id === 'react' ? runtime.React : {})
}

function translate(dict: Record<string, string>) {
  return (key: string, params?: Record<string, unknown>): string => {
    const template = dict[key] ?? key
    if (params === undefined) return template
    return template.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match)
  }
}

type ToolState = 'enabled' | 'pending' | 'disabled'

interface SnapshotTool {
  name: string
  description: string
  fixed: boolean
  fixedReason: string | null
  globalState: ToolState
  group: string
  sessionState: ToolState
  override: null
  enabled: boolean
  disabled: boolean
}

interface Snapshot {
  sessionId: string
  tools: SnapshotTool[]
  groups: ReturnType<typeof classifyTools>['groups']
  patterns: string[]
  disabled: string[]
  autoload: boolean
  overrides: { name: string; state: ToolState }[]
  revision: number
  search: ReturnType<typeof indexFromCatalog>
}

const TOOLS = [
  { name: 'read', description: 'Reads files from disk.', fixed: false, fixedReason: null, globalState: 'enabled' },
  { name: 'web', description: 'Searches the web.', fixed: false, fixedReason: null, globalState: 'disabled' },
  { name: 'browser_open', description: 'Open a browser page.', fixed: false, fixedReason: null, globalState: 'pending' },
  { name: 'browser_click', description: 'Click a browser element.', fixed: false, fixedReason: null, globalState: 'pending' },
  { name: 'own_tool', description: 'Agent-owned fixture.', fixed: true, fixedReason: 'agent-scope', globalState: 'enabled' },
] as const

function snapshot(overrides: { name: string; state: ToolState }[] = [], revision = 1, sessionId = 'session-1'): Snapshot {
  const config = resolveConfig({
    groups: [{ id: 'browser', include: ['browser_*'], description: 'Browser tools' }],
  })
  const catalog = buildCatalog(
    TOOLS.map(tool => ({ name: tool.name, description: tool.description, parameters: {} })),
    config.groups,
    config.charactersPerToken,
  )
  const classified = classifyTools(TOOLS.map(tool => tool.name))
  return {
    sessionId,
    tools: TOOLS.map(tool => ({
      ...tool,
      group: classified.groupOf.get(tool.name) ?? 'plugin:other',
      sessionState: tool.globalState,
      override: null,
      enabled: tool.globalState === 'enabled',
      disabled: tool.globalState === 'disabled',
    })),
    groups: classified.groups,
    patterns: ['read'],
    disabled: ['web'],
    autoload: false,
    overrides: [...overrides],
    revision,
    search: indexFromCatalog(catalog),
  }
}

function createProjection(initial: { revision: number | null; tools: unknown[] }) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    face: {
      getSnapshot: () => value,
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    },
    update(next: { revision: number | null; tools: unknown[] }) {
      value = next
      for (const listener of listeners) listener()
    },
    get value() { return value },
  }
}

interface HarnessOptions {
  snapshot?: Snapshot
  initialOverrides?: { name: string; state: ToolState }[]
  failSave?: boolean
  loadGates?: Record<string, Promise<void>>
}

function setupPage(options: HarnessOptions = {}) {
  const runtime = createHooksRuntime()
  const module = loadModule(runtime)
  const snapshots = new Map<string, Snapshot>()
  const projections = new Map<string, ReturnType<typeof createProjection>>()
  const writes: { sessionId: string; name: string; state: string | null }[] = []
  let revision = 1
  const failSave = options.failSave === true
  const ensure = (sessionId: string) => {
    if (!snapshots.has(sessionId)) {
      const value = sessionId === 'session-1'
        ? { ...(options.snapshot ?? snapshot(options.initialOverrides ?? [])), sessionId }
        : snapshot([{ name: 'web', state: 'enabled' }], 60, sessionId)
      snapshots.set(sessionId, value)
      projections.set(sessionId, createProjection({
        revision: value.revision,
        tools: [...value.overrides],
      }))
    }
    return snapshots.get(sessionId)!
  }
  const dictionary: Record<string, string> = {}
  let definition: Record<string, unknown> | undefined
  let pageRegistration: { options: Record<string, unknown>; component: (props: Record<string, unknown>) => unknown } | undefined
  let titleRegistration: { options: Record<string, unknown>; component: (props: Record<string, unknown>) => unknown } | undefined
  const slots = {
    inject: (_owner: string, register: () => unknown) => { register(); return () => {} },
    register: (entry: Record<string, unknown>, component: (props: Record<string, unknown>) => unknown) => {
      if (entry.name === 'sidebar.right.pane.tab') pageRegistration = { options: entry, component }
      if (entry.name === 'sidebar.right.pane.tab.title') titleRegistration = { options: entry, component }
      return () => {}
    },
  }
  const connection = {
    rpc: {
      call: async (_channel: string, endpoint: string, payload: { args: Record<string, unknown> }) => {
        const args = payload.args
        const sessionId = String(args.sessionId)
        if (endpoint === 'progressiveTools/sessionCatalog') {
          const gate = options.loadGates?.[sessionId]
          if (gate !== undefined) await gate
          return { ok: true, value: ensure(sessionId) }
        }
        if (endpoint === 'progressiveTools/setSessionTool') {
          if (failSave) throw new Error('refused')
          const value = ensure(sessionId)
          const name = String(args.name)
          const state = args.state as 'enabled' | 'pending' | 'disabled' | null
          writes.push({ sessionId, name, state })
          revision += 1
          const overrides = withSessionTool(value.overrides as { name: string; state: 'enabled' | 'pending' | 'disabled' }[], name, state)
          value.overrides = overrides
          value.revision = revision
          projections.get(sessionId)!.update({ revision, tools: overrides })
          return { ok: true, value: { saved: true, revision, overrides } }
        }
        if (endpoint === 'progressiveTools/clearSessionTools') {
          if (failSave) throw new Error('refused')
          const value = ensure(sessionId)
          writes.push({ sessionId, name: '', state: null })
          revision += 1
          value.overrides = []
          value.revision = revision
          projections.get(sessionId)!.update({ revision, tools: [] })
          return { ok: true, value: { saved: true, revision, overrides: [] } }
        }
        return { ok: true, value: {} }
      },
    },
  }
  const locale = {
    register: (_ns: string, dictionaries: Record<string, Record<string, string>>) => {
      Object.assign(dictionary, dictionaries.zh ?? {})
      return () => {}
    },
    bind: () => translate(dictionary),
  }
  let scope: Record<string, unknown>
  const effect = (fn: () => unknown) => fn()
  const root = {
    effect,
    locale,
    connection,
    slots,
    inject: (_services: string[], callback: (inner: Record<string, unknown>) => unknown) => {
      callback(scope)
      return () => {}
    },
  }
  const tabs = {
    register: (value: Record<string, unknown>) => {
      definition = value
      return () => {}
    },
  }
  const sessions = {
    binding: (id: string) => {
      const projection = projections.get(id)
      if (projection === undefined) return undefined
      return {
        session: {
          projections: {
            faceOf: (key: string) => key === PROJECTION_KEY ? projection.face : undefined,
          },
        },
      }
    },
  }
  scope = Object.assign({}, root, { sidebarRightTabs: tabs, sessions })
  module.apply(root)
  if (definition === undefined) throw new Error('sidebar tab definition was not registered')
  if (pageRegistration === undefined) throw new Error('session page was not registered')
  const ensureAll = (id: string) => {
    ensure(id)
    return id
  }
  return {
    runtime,
    module,
    definition,
    pageRegistration,
    titleRegistration,
    projections,
    writeCalls: writes,
    ensureProjection: (id: string) => ensureAll(id),
    get projection(): ReturnType<typeof createProjection> {
      return projections.get('session-1')!
    },
  }
}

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

function summaryOf(tree: unknown): Node {
  const summary = findAll(tree, node => node.props.className === 'dpt-session-summary')[0]
  if (summary === undefined) throw new Error('session summary missing')
  return summary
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

function expandPendingGroups(tree: unknown): number {
  const toggles = findAll(tree, node =>
    node.type === 'button'
    && node.props.className === 'dpt-group-toggle'
    && node.props['aria-expanded'] === false)
  for (const toggle of toggles) (toggle.props.onClick as () => void)()
  return toggles.length
}

function nameNodes(tree: unknown): string[] {
  return findAll(tree, node => node.props.className === 'dpt-row-name').map(node => {
    const name = texts(node).find(text => /^[a-z_]+$/.test(text))
    return name ?? ''
  })
}

async function flush(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0))
  await Promise.resolve()
}

function propsFor(harness: ReturnType<typeof setupPage>, sessionId = 'session-1'): Record<string, unknown> {
  return (harness.pageRegistration.options.inject as (id: string) => Record<string, unknown>)(sessionId)
}

function render(harness: ReturnType<typeof setupPage>, props: Record<string, unknown>): unknown {
  return harness.runtime.render(harness.pageRegistration.component, props)
}

function ensurePendingCard(
  harness: ReturnType<typeof setupPage>,
  props: Record<string, unknown>,
  tree: unknown,
): unknown {
  const toggle = findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]
  if (toggle?.props['aria-expanded'] !== false) return tree
  ;(toggle.props.onClick as () => void)()
  return render(harness, props)
}

async function load(harness: ReturnType<typeof setupPage>, sessionId = 'session-1', openPending = true) {
  const props = propsFor(harness, sessionId)
  let tree = render(harness, props)
  await flush()
  tree = render(harness, props)
  if (openPending) tree = ensurePendingCard(harness, props, tree)
  return { props, tree }
}

describe('session tool page client', () => {
  it('registers a session tab type with a direct guide entry', () => {
    const harness = setupPage()
    expect(harness.module.inject).toEqual(['slots', 'locale', 'connection'])
    expect(harness.definition.kind).toBe('dsh-progressive-tools/tool-selection')
    expect(harness.definition.id).toBe(PACKAGE)
    const guide = harness.definition.guide as { id: string; order: number; title: () => string; description: () => string }[]
    expect(guide).toHaveLength(1)
    expect(guide[0]?.id).toBe('tool-selection')
    expect(guide[0]?.order).toBe(30)
    expect(guide[0]?.title()).toBe('工具裁剪')
    expect(harness.pageRegistration.options.name).toBe('sidebar.right.pane.tab')
    expect(harness.pageRegistration.options.key).toBe(PACKAGE)
    const titleRegistration = harness.titleRegistration
    if (titleRegistration === undefined) throw new Error('session tab title was not registered')
    expect(titleRegistration.options.name).toBe('sidebar.right.pane.tab.title')
    expect(titleRegistration.options.key).toBe(PACKAGE)
    const titleTree = harness.runtime.render(titleRegistration.component, {
      useTabInfo: () => ({ tab: { title: '工具裁剪' } }),
    })
    expect(texts(titleTree).join('')).toBe('工具裁剪')
    expect(findAll(titleTree, node => node.props.className === 'dpt-tab-icon')).toHaveLength(1)
    const inject = harness.pageRegistration.options.inject as (id: string) => Record<string, unknown>
    const first = inject('session-1')
    const second = inject('session-1')
    for (const key of ['loadSessionCatalog', 'saveSessionTool', 'clearSessionTools', 'subscribeOverrides', 't']) {
      expect(first[key]).toBe(second[key])
    }
  })

  it('starts with the deferred catalog collapsed', async () => {
    const harness = setupPage()
    const { tree } = await load(harness, 'session-1', false)
    const toggle = findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]
    expect(toggle?.props['aria-expanded']).toBe(false)
    expect(toggle?.props['aria-label']).toBe('展开按需目录（2）')
    const catalog = findAll(tree, node => node.props.className === 'dpt-catalog')[0]
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-title')[0] ?? {}).join('')).toBe('按需目录')
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-number')[0] ?? {}).join('')).toBe('2')
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-unit')[0] ?? {}).join('')).toBe('个工具')
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-description')[0] ?? {}).join(''))
      .toBe('不占用每轮请求，模型需要时再发现和调用')
    expect(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-ruler-tick')).toHaveLength(2)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-body')).toHaveLength(0)
    expect(findAll(tree, node => node.props['aria-controls'] === 'dpt-session-pending-tools')).toHaveLength(0)
    expect(findAll(tree, node => node.props['aria-controls'] === 'dpt-session-disabled-tools')).toHaveLength(0)
    expect(findAll(tree, node => node.props.className === 'dpt-group-toggle')).toHaveLength(0)
    expect(texts(tree).join(' ')).not.toContain('个工具。')
  })

  it('keeps the disabled section inside the deferred catalog', async () => {
    const harness = setupPage()
    const { tree } = await load(harness)
    const catalog = findAll(tree, node => node.props.className === 'dpt-catalog')[0]
    const body = findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-body')[0]
    expect(body).toBeDefined()
    expect(findAll(body ?? {}, node => node.props['aria-controls'] === 'dpt-session-disabled-tools')).toHaveLength(1)
    expect(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-heading')[0]?.type).toBe('h4')
    expect(findAll(body ?? {}, node => node.props.className === 'dpt-section-heading')[0]?.type).toBe('h5')
  })

  it('renders all three states and leaves fixed tools disabled', async () => {
    const harness = setupPage()
    const { props, tree: loaded } = await load(harness)
    expect(headingsOf(loaded)).toEqual(['已启用 2', '按需目录 2', '已禁用 1'])
    expect(sectionCountsOf(loaded)).toEqual(['2', '2', '1'])
    expect(overviewItemsOf(loaded)).toEqual(['已启用 2', '按需 2', '已禁用 1'])
    const catalog = findAll(loaded, node => node.props.className === 'dpt-catalog')[0]
    expect(catalog).toBeDefined()
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-title')[0] ?? {}).join('')).toBe('按需目录')
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-description')[0] ?? {}).join(''))
      .toBe('不占用每轮请求，模型需要时再发现和调用')
    expect(texts(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-unit')[0] ?? {}).join('')).toBe('个工具')
    expect(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-ruler-group')).toHaveLength(1)
    expect(findAll(catalog ?? {}, node => node.props.className === 'dpt-catalog-ruler-tick')).toHaveLength(2)
    const summary = summaryOf(loaded)
    expect(texts(summary).join('')).toBe('全部跟随全局配置')
    expect(findAll(summary, node => node.props.className === 'dpt-reset-all')).toHaveLength(0)
    expect(findAll(summary, node => node.props.className === 'dpt-session-summary-dot')[0]?.props['data-active']).toBe('false')
    expect(controlOf(loaded, 'browser_open')).toBeUndefined()
    expect(expandPendingGroups(loaded)).toBeGreaterThan(0)
    const tree = render(harness, props)
    expect(stateOf(tree, 'read')).toBe('enabled')
    expect(stateOf(tree, 'web')).toBe('disabled')
    expect(stateOf(tree, 'browser_open')).toBe('pending')
    const deferredState = findAll(controlOf(tree, 'browser_open') ?? {}, node =>
      node.props.role === 'radio' && node.props['data-state'] === 'pending')[0]
    expect(texts(deferredState ?? {}).join('')).toBe('按需')
    expect(stateOf(tree, 'own_tool')).toBe('enabled')
    expect(controlOf(tree, 'own_tool')?.props.title).toBe('注册在 agent 自身作用域，宿主无法隐藏；禁用不能保证模型看不到它。')
    const controls = findAll(controlOf(tree, 'own_tool') ?? {}, node => node.props.disabled === true)
    expect(controls.length).toBe(3)
    expect(findAll(controlOf(tree, 'web') ?? {}, node => node.props.disabled === true)).toHaveLength(0)
  })

  it('filters with the existing search ranking without changing states', async () => {
    const harness = setupPage()
    const { props, tree: loaded } = await load(harness)
    const input = findAll(loaded, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (input === undefined) throw new Error('search input missing')
    const changeInput = input.props.onChange as (event: { target: { value: string } }) => void
    changeInput({ target: { value: 'open' } })
    let tree = render(harness, props)
    expect(headingsOf(tree)).toEqual(['已启用 0', '按需目录 1', '已禁用 0'])
    expect(nameNodes(tree)).toEqual(['browser_open'])
    expect(stateOf(tree, 'browser_open')).toBe('pending')
    expect(harness.writeCalls).toHaveLength(0)
    const filtered = findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (filtered === undefined) throw new Error('search input missing')
    ;(filtered.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'zzzz' } })
    tree = render(harness, props)
    expect(texts(tree).join('')).toContain('没有匹配的工具。')
    expect(findAll(tree, node => node.type === 'div' && node.props.className === 'dpt-states')).toHaveLength(0)
  })

  it('clears the search from the field control', async () => {
    const harness = setupPage()
    const { props, tree: loaded } = await load(harness)
    expect(findAll(loaded, node => node.type === 'button' && node.props.className === 'dpt-search-clear')).toHaveLength(0)
    const input = findAll(loaded, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (input === undefined) throw new Error('search input missing')
    ;(input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'open' } })
    let tree = render(harness, props)
    const clear = findAll(tree, node => node.type === 'button' && node.props.className === 'dpt-search-clear')[0]
    if (clear === undefined) throw new Error('search clear button missing')
    ;(clear.props.onClick as () => void)()
    tree = render(harness, props)
    const cleared = findAll(tree, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    expect(cleared?.props.value).toBe('')
    expect(findAll(tree, node => node.type === 'button' && node.props.className === 'dpt-search-clear')).toHaveLength(0)
    expect(headingsOf(tree)).toEqual(['已启用 2', '按需目录 2', '已禁用 1'])
  })

  it('locks search results open and restores the collapsed catalog after clearing', async () => {
    const harness = setupPage()
    const { props, tree: collapsed } = await load(harness, 'session-1', false)
    const input = findAll(collapsed, node => node.type === 'input' && node.props.className === 'dpt-search')[0]
    if (input === undefined) throw new Error('search input missing')
    ;(input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'open' } })
    let tree = render(harness, props)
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
    tree = render(harness, props)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]?.props['aria-expanded']).toBe(false)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-toggle')[0]?.props.disabled).not.toBe(true)
    expect(findAll(tree, node => node.props.className === 'dpt-catalog-body')).toHaveLength(0)
    expect(findAll(tree, node => node.props['aria-controls'] === 'dpt-session-disabled-tools')).toHaveLength(0)
    expect(findAll(tree, node => node.props.className === 'dpt-section-toggle').every(node => node.props.disabled !== true)).toBe(true)
  })

  it('lets a session defer a tool that global autoload promoted', async () => {
    const base = snapshot()
    const autoload = {
      ...base,
      autoload: true,
      tools: base.tools.map(tool => tool.globalState === 'enabled' || tool.globalState === 'disabled'
        ? tool
        : { ...tool, globalState: 'enabled' as const, sessionState: 'enabled' as const, enabled: true, disabled: false }),
    }
    const harness = setupPage({ snapshot: autoload })
    const { props, tree: loaded } = await load(harness)
    expect(headingsOf(loaded)).toEqual(['已启用 4', '按需目录 0', '已禁用 1'])
    clickState(loaded, 'browser_open', 'pending')
    let tree = render(harness, props)
    expect(headingsOf(tree)).toEqual(['已启用 3', '按需目录 1', '已禁用 1'])
    await flush()
    tree = render(harness, props)
    expect(headingsOf(tree)).toEqual(['已启用 3', '按需目录 1', '已禁用 1'])
    expect(expandPendingGroups(tree)).toBeGreaterThan(0)
    tree = render(harness, props)
    expect(stateOf(tree, 'browser_open')).toBe('pending')
    expect(harness.writeCalls).toEqual([
      { sessionId: 'session-1', name: 'browser_open', state: 'pending' },
    ])
  })

  it('saves an optimistic change without a transient save notice', async () => {
    const harness = setupPage()
    const { props, tree: loaded } = await load(harness, 'session-1')
    clickState(loaded, 'web', 'pending')
    let tree = render(harness, props)
    expect(headingsOf(tree)).toEqual(['已启用 2', '按需目录 3', '已禁用 0'])
    expect(sectionCountsOf(tree)).toEqual(['2', '3', '0'])
    expect(overviewItemsOf(tree)).toEqual(['已启用 2', '按需 3', '已禁用 0'])
    const summary = summaryOf(tree)
    expect(texts(summary).join('')).toContain('本会话已自定义 1 项')
    expect(findAll(summary, node => node.props.className === 'dpt-reset-all')).toHaveLength(1)
    expect(findAll(summary, node => node.props.className === 'dpt-session-summary-dot')[0]?.props['data-active']).toBe('true')
    expect(expandPendingGroups(tree)).toBeGreaterThan(0)
    expect(findAll(tree, node => node.props.role === 'status')).toHaveLength(0)
    tree = render(harness, props)
    expect(stateOf(tree, 'web')).toBe('pending')
    await flush()
    tree = render(harness, props)
    expect(headingsOf(tree)).toEqual(['已启用 2', '按需目录 3', '已禁用 0'])
    expect(findAll(tree, node => node.props.role === 'status')).toHaveLength(0)
    expect(harness.writeCalls).toEqual([{ sessionId: 'session-1', name: 'web', state: 'pending' }])
  })

  it('rolls an optimistic change back when the save fails', async () => {
    const harness = setupPage({ failSave: true })
    const { props, tree: loaded } = await load(harness)
    clickState(loaded, 'web', 'enabled')
    let tree = render(harness, props)
    expect(stateOf(tree, 'web')).toBe('enabled')
    await flush()
    tree = render(harness, props)
    expect(stateOf(tree, 'web')).toBe('disabled')
    expect(texts(tree).join('')).toContain('保存失败：refused')
    expect(headingsOf(tree)).toEqual(['已启用 2', '按需目录 2', '已禁用 1'])
  })

  it('adopts a newer choice pushed by the session projection', async () => {
    const harness = setupPage()
    const { props } = await load(harness)
    harness.projection.update({ revision: 2, tools: [{ name: 'read', state: 'disabled' }] })
    const tree = render(harness, props)
    expect(stateOf(tree, 'read')).toBe('disabled')
    expect(headingsOf(tree)).toEqual(['已启用 1', '按需目录 2', '已禁用 2'])
  })

  it('clears all session choices while preserving global states', async () => {
    const harness = setupPage({
      initialOverrides: [
        { name: 'read', state: 'pending' },
        { name: 'ghost', state: 'disabled' },
      ],
    })
    const { props, tree: loaded } = await load(harness)
    expect(expandPendingGroups(loaded)).toBeGreaterThan(0)
    let initial = render(harness, props)
    expect(texts(initial).join('')).toContain('另有 1 项已保存的选择')
    expect(stateOf(initial, 'read')).toBe('pending')
    const resetAll = findAll(initial, node => node.type === 'button' && node.props.className === 'dpt-reset-all')[0]
    if (resetAll === undefined) throw new Error('reset-all button missing')
    ;(resetAll.props.onClick as () => void)()
    let tree = render(harness, props)
    expect(stateOf(tree, 'read')).toBe('enabled')
    await flush()
    tree = render(harness, props)
    expect(headingsOf(tree)).toEqual(['已启用 2', '按需目录 2', '已禁用 1'])
    expect(overviewItemsOf(tree)).toEqual(['已启用 2', '按需 2', '已禁用 1'])
    const summary = summaryOf(tree)
    expect(texts(summary).join('')).toBe('全部跟随全局配置')
    expect(findAll(summary, node => node.props.className === 'dpt-reset-all')).toHaveLength(0)
    expect(harness.writeCalls).toEqual([{ sessionId: 'session-1', name: '', state: null }])
  })

  it('cancels an in-flight load when switching sessions', async () => {
    let releaseOne!: () => void
    let releaseTwo!: () => void
    const gateOne = new Promise<void>(resolve => { releaseOne = resolve })
    const gateTwo = new Promise<void>(resolve => { releaseTwo = resolve })
    const harness = setupPage({ loadGates: { 'session-1': gateOne, 'session-2': gateTwo } })
    const propsOne = propsFor(harness, 'session-1')
    const propsTwo = propsFor(harness, 'session-2')
    render(harness, propsOne)
    const treeOne = render(harness, propsTwo)
    expect(texts(treeOne).join('')).toContain('正在读取工具列表')
    releaseTwo()
    await flush()
    let tree = ensurePendingCard(harness, propsTwo, render(harness, propsTwo))
    expect(headingsOf(tree).length).toBe(3)
    releaseOne()
    await flush()
    tree = render(harness, propsTwo)
    expect(stateOf(tree, 'read')).toBe('enabled')
    expect(stateOf(tree, 'web')).toBe('enabled')
    expect(texts(tree).join('')).not.toContain('refused')
  })

  it('restores one tool to inheritance without clearing the others', async () => {
    const harness = setupPage({
      initialOverrides: [
        { name: 'read', state: 'pending' },
        { name: 'web', state: 'enabled' },
      ],
    })
    const { props, tree: loaded } = await load(harness)
    expect(expandPendingGroups(loaded)).toBeGreaterThan(0)
    const tree = render(harness, props)
    expect(stateOf(tree, 'read')).toBe('pending')
    const row = findAll(tree, node => node.props.className === 'dpt-row' && texts(node).includes('read'))[0]
    expect(texts(row ?? {}).join('')).toContain('仅当前会话')
    const reset = findAll(row ?? {}, node => node.type === 'button' && node.props.className === 'dpt-reset')[0]
    if (reset === undefined) throw new Error('reset button missing')
    expect(reset.props['aria-label']).toBe('恢复继承 (read)')
    ;(reset.props.onClick as () => void)()
    let next = render(harness, props)
    expect(stateOf(next, 'read')).toBe('enabled')
    await flush()
    next = render(harness, props)
    expect(stateOf(next, 'web')).toBe('enabled')
    expect(harness.writeCalls).toEqual([{ sessionId: 'session-1', name: 'read', state: null }])
  })

  it('shows loading rather than the previous session while the new session loads', async () => {
    let releaseTwo!: () => void
    const gateTwo = new Promise<void>(resolve => { releaseTwo = resolve })
    const harness = setupPage({ loadGates: { 'session-2': gateTwo } })
    const loaded = await load(harness, 'session-1')
    expect(stateOf(loaded.tree, 'read')).toBe('enabled')
    const propsTwo = propsFor(harness, 'session-2')
    let tree = render(harness, propsTwo)
    expect(texts(tree).join('')).toContain('正在读取工具列表')
    expect(findAll(tree, node => node.type === 'div' && node.props.className === 'dpt-states')).toHaveLength(0)
    releaseTwo()
    await flush()
    tree = ensurePendingCard(harness, propsTwo, render(harness, propsTwo))
    expect(headingsOf(tree)).toHaveLength(3)
    expect(stateOf(tree, 'web')).toBe('enabled')
  })

})

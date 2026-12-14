/**
 * Group tools for the management page.
 *
 * DSH's own tools map to a function, known plugin families map to a display
 * label, and an unknown plugin keeps its name prefix as its family. Exact DSH
 * names win over the plugin rules because a plugin may shadow a built-in tool
 * with a shared prefix (for example `web_search` under `web_`).
 *
 * The host computes this once per catalog snapshot; the page only renders the
 * metadata, so the tables cannot drift between the two sides.
 */

export type ToolGroupKind = 'builtin' | 'plugin'

export interface ToolGroupInfo {
  /** Prefixed with its kind so built-in and plugin ids cannot collide. */
  readonly id: string
  readonly kind: ToolGroupKind
  /** English fallback when no locale key exists. */
  readonly label: string | null
  readonly labelKey: string | null
}

export interface ToolClassification {
  /** Built-in groups in their fixed order, then plugin groups by label. */
  readonly groups: readonly ToolGroupInfo[]
  readonly groupOf: ReadonlyMap<string, string>
}

const BUILTIN_EXACT: Readonly<Record<string, string>> = {
  read: 'files',
  write: 'files',
  edit: 'files',
  apply_patch: 'files',
  glob: 'files',
  grep: 'files',
  read_image: 'files',
  working_directory: 'files',
  create_worktree: 'files',
  str_replace_editor: 'files',
  load_workspace_dependencies: 'files',
  bash: 'terminal',
  pwsh: 'terminal',
  web_search: 'web',
  web_fetch: 'web',
  job_output: 'terminal',
  terminal_send: 'terminal',
  terminal_signal: 'terminal',
  user_terminal_list: 'terminal',
  user_terminal_read: 'terminal',
  todo_write: 'tasks',
  create_goal: 'tasks',
  get_goal: 'tasks',
  update_goal: 'tasks',
  exit_plan_mode: 'tasks',
  subagent: 'agents',
  subagent_fork: 'agents',
  list_subagent_models: 'agents',
  send_message: 'agents',
  wait_agent: 'agents',
  list_agents: 'agents',
  interrupt_agent: 'agents',
  team_task_create: 'agents',
  team_task_get: 'agents',
  team_task_list: 'agents',
  team_task_update: 'agents',
  workflow: 'workflow',
  ralph: 'workflow',
  ask_user_question: 'ui',
  present: 'ui',
  propose_action: 'ui',
  office_convert: 'ui',
  office_recalculate: 'ui',
  office_render: 'ui',
  cua: 'ui',
  tool_search: 'tools',
  tool_dispatch: 'tools',
  tool_result_read: 'tools',
  plugin_manager: 'tools',
  plugin_market: 'tools',
  skill: 'tools',
  cordis_inspect_list: 'tools',
  cordis_inspect_query: 'tools',
  cordis_inspect_self: 'tools',
  cordis_define: 'tools',
  cordis_run: 'tools',
  cordis_stop: 'tools',
  cordis_undefine: 'tools',
  lsp: 'tools',
  schedule_create: 'workflow',
  schedule_list: 'workflow',
  schedule_view: 'workflow',
  schedule_edit: 'workflow',
  session_trace: 'sessions',
  session_event_trace: 'sessions',
  list_mcp_resources: 'tools',
  list_mcp_resource_templates: 'tools',
  read_mcp_resource: 'tools',
}

const BUILTIN_PREFIXES: readonly (readonly [string, string])[] = [
  ['job_', 'terminal'],
  ['terminal_', 'terminal'],
  ['schedule_', 'workflow'],
  ['workflow_', 'workflow'],
  ['office_', 'ui'],
  ['team_task_', 'agents'],
  ['subagent', 'agents'],
  ['todo_', 'tasks'],
  ['plugin_', 'tools'],
  ['cordis_', 'tools'],
  ['session_', 'sessions'],
]

const BUILTIN_ORDER = ['files', 'terminal', 'web', 'tasks', 'agents', 'sessions', 'workflow', 'ui', 'tools'] as const

const BUILTIN_LABELS: Readonly<Record<string, string>> = {
  files: 'groupFiles',
  terminal: 'groupTerminal',
  web: 'groupWeb',
  tasks: 'groupTasks',
  agents: 'groupAgents',
  sessions: 'groupSessions',
  workflow: 'groupWorkflow',
  ui: 'groupUi',
  tools: 'groupTools',
}

const PLUGIN_RULES: readonly { readonly id: string; readonly prefixes: readonly string[] }[] = [
  { id: 'ide', prefixes: ['ide_'] },
  { id: 'task-board', prefixes: ['task_board_'] },
  { id: 'web-search-extend', prefixes: ['web_'] },
  { id: 'ssh', prefixes: ['ssh_'] },
  { id: 'git-graph', prefixes: ['git_'] },
  { id: 'agent-loom', prefixes: ['loom_'] },
  { id: 'modsearch', prefixes: ['read_page', 'x_search'] },
  { id: 'mcp', prefixes: ['mcp_', 'mcp__'] },
]

const PLUGIN_LABELS: Readonly<Record<string, string>> = {
  ide: 'IDE Bridge',
  'task-board': 'Task Board',
  'web-search-extend': 'Web Search Extend',
  ssh: 'SSH',
  'git-graph': 'Git Graph',
  'agent-loom': 'Agent Loom',
  modsearch: 'Web & X Search',
  mcp: 'MCP',
}

const PLUGIN_LABEL_KEYS: Readonly<Record<string, string>> = {
  ide: 'pluginIde',
  'task-board': 'pluginTaskBoard',
  'web-search-extend': 'pluginWebSearchExtend',
  ssh: 'pluginSsh',
  'git-graph': 'pluginGitGraph',
  'agent-loom': 'pluginAgentLoom',
  modsearch: 'pluginModsearch',
  mcp: 'pluginMcp',
}

const GENERIC_PREFIXES = new Set([
  'get', 'set', 'list', 'create', 'delete', 'update', 'add', 'remove',
  'cancel', 'run', 'start', 'stop', 'send', 'read', 'write', 'new', 'check',
])

function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key)
}

function builtinGroupOf(name: string): string | null {
  if (hasOwn(BUILTIN_EXACT, name)) return BUILTIN_EXACT[name] ?? null
  for (const [prefix, group] of BUILTIN_PREFIXES) {
    if (name.startsWith(prefix)) return group
  }
  return null
}

function pluginFamily(name: string): string {
  const parts = name.split('_').filter(part => part !== '')
  if (parts.length < 2) return ''
  if (GENERIC_PREFIXES.has(parts[0] ?? '')) return `${parts[0] ?? ''}_${parts[1] ?? ''}`
  return parts[0] ?? ''
}

function prettify(prefix: string): string {
  return prefix
    .split('_')
    .filter(part => part !== '')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

interface PluginGroup {
  readonly id: string
  readonly label: string | null
  readonly labelKey: string | null
}

function pluginGroupOf(name: string): PluginGroup {
  for (const rule of PLUGIN_RULES) {
    if (rule.prefixes.some(prefix => name.startsWith(prefix))) {
      return {
        id: rule.id,
        label: PLUGIN_LABELS[rule.id] ?? prettify(rule.id),
        labelKey: PLUGIN_LABEL_KEYS[rule.id] ?? null,
      }
    }
  }
  const family = pluginFamily(name)
  if (family === '') return { id: 'other', label: null, labelKey: null }
  return {
    id: family,
    label: PLUGIN_LABELS[family] ?? prettify(family),
    labelKey: PLUGIN_LABEL_KEYS[family] ?? null,
  }
}

function groupInfo(kind: ToolGroupKind, id: string, label: string | null, labelKey: string | null): ToolGroupInfo {
  return { id: `${kind}:${id}`, kind, label, labelKey }
}

/**
 * Classify tool names into the groups the page renders.
 * @param names - catalog tool names in display order.
 * @returns group metadata and a name-to-group-id map.
 */
export function classifyTools(names: readonly string[]): ToolClassification {
  const builtin = new Map<string, ToolGroupInfo>()
  const plugins = new Map<string, ToolGroupInfo>()
  const groupOf = new Map<string, string>()
  for (const name of names) {
    const builtinGroup = builtinGroupOf(name)
    if (builtinGroup !== null) {
      const info = builtin.get(builtinGroup) ?? groupInfo('builtin', builtinGroup, null, BUILTIN_LABELS[builtinGroup] ?? null)
      builtin.set(builtinGroup, info)
      groupOf.set(name, info.id)
      continue
    }
    const plugin = pluginGroupOf(name)
    const info = plugins.get(plugin.id) ?? groupInfo('plugin', plugin.id, plugin.label, plugin.labelKey)
    plugins.set(plugin.id, info)
    groupOf.set(name, info.id)
  }
  const builtinGroups = BUILTIN_ORDER
    .filter(id => builtin.has(id))
    .map(id => builtin.get(id))
    .filter((group): group is ToolGroupInfo => group !== undefined)
  const pluginGroups = [...plugins.values()].sort((left, right) => {
    if (left.label === null) return 1
    if (right.label === null) return -1
    return left.label.localeCompare(right.label)
  })
  return { groups: [...builtinGroups, ...pluginGroups], groupOf }
}

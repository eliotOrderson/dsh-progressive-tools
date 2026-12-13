window.__ModuleLoader__.load({
  id: '@mr.robot/dsh-progressive-tools',
  factory(require) {
    const React = require('react')
    const { useEffect, useMemo, useRef, useState } = React
    const h = React.createElement

    const PACKAGE = '@mr.robot/dsh-progressive-tools'
    const NS = 'progressiveTools'
    const SLOT = 'plugins.bundle.config'
    const REMOTE = 'progressiveTools'
    const STYLE_ID = 'dsh-progressive-tools/config.css'

    const zh = {
      title: '工具',
      description: '打开开关即默认直接出现在工具面；关闭后交给按需目录，由模型用 tool_search 发现、经 tool_dispatch 调用。保存会写入 profile 配置并立即生效，无需重启插件。',
      enabled: '已启用（{count}）',
      pending: '未启用（{count}）',
      builtinTools: 'DSH 内置',
      pluginTools: '插件',
      groupFiles: '文件与目录',
      groupTerminal: '命令与终端',
      groupWeb: '网页与网络',
      groupTasks: '任务与目标',
      groupAgents: '协作与子代理',
      groupSessions: '会话与历史',
      groupWorkflow: '工作流与自动化',
      groupUi: '交互与展示',
      groupTools: '工具与技能',
      groupOther: '其他插件',
      pluginIde: 'IDE 桥接',
      pluginTaskBoard: '任务看板',
      pluginWebSearchExtend: '网页搜索扩展',
      pluginSsh: 'SSH',
      pluginGitGraph: 'Git 图谱',
      pluginAgentLoom: 'Agent Loom',
      pluginModsearch: '网页与 X 搜索',
      pluginMcp: 'MCP',
      expandSection: '展开{section}',
      collapseSection: '收起{section}',
      loading: '正在读取工具列表…',
      unavailable: '无法读取工具列表：{reason}',
      retry: '重试',
      fixed: '固定',
      fixedHint: '始终可用：插件自身工具或 agent 作用域注册的工具。',
      toggleLabel: '切换 {name}',
      emptyEnabled: '当前没有已启用的工具。',
      emptyPending: '所有工具都已启用。',
      summary: '选择哪些工具默认留在工具面上。',
      total: '共 {count} 个工具。关闭不会删除工具：按需目录仍可发现并调用它。',
      saving: '正在保存…',
      timeout: '保存结果未确认（超过 {seconds} 秒）。请重新读取后再试。',
      saved: '已保存',
      refresh: '重新读取',
      autoload: 'autoloadMaxTools 已开启：剩余工具也已直接可用，开关暂不生效。',
    }

    const en = {
      title: 'Tools',
      description: 'A tool that is on stays on the default surface. Turning it off hands it to the on-demand catalog, where the model finds it with tool_search and calls it through tool_dispatch. Saving writes the profile configuration and applies it without restarting the plugin.',
      enabled: 'Enabled ({count})',
      pending: 'Not enabled ({count})',
      builtinTools: 'DSH built-in',
      pluginTools: 'Plugins',
      groupFiles: 'Files & directories',
      groupTerminal: 'Shell & terminal',
      groupWeb: 'Web',
      groupTasks: 'Tasks & goals',
      groupAgents: 'Agents & collaboration',
      groupSessions: 'Sessions & history',
      groupWorkflow: 'Workflow & automation',
      groupUi: 'Interaction & display',
      groupTools: 'Tools & skills',
      groupOther: 'Other plugins',
      pluginIde: 'IDE Bridge',
      pluginTaskBoard: 'Task Board',
      pluginWebSearchExtend: 'Web Search Extend',
      pluginSsh: 'SSH',
      pluginGitGraph: 'Git Graph',
      pluginAgentLoom: 'Agent Loom',
      pluginModsearch: 'Web & X Search',
      pluginMcp: 'MCP',
      expandSection: 'Expand {section}',
      collapseSection: 'Collapse {section}',
      loading: 'Reading the tool list…',
      unavailable: 'The tool list is unavailable: {reason}',
      retry: 'Retry',
      fixed: 'Fixed',
      fixedHint: 'Always available: a plugin tool or an agent-scope registration.',
      toggleLabel: 'Toggle {name}',
      emptyEnabled: 'No tools are enabled.',
      emptyPending: 'Every tool is enabled.',
      summary: 'Choose which tools stay on the default surface.',
      total: 'Tool count: {count}. Turning a tool off keeps it reachable: discovery and dispatch still reach it.',
      saving: 'Saving…',
      timeout: 'The save was not confirmed within {seconds}s. Reload and try again.',
      saved: 'Saved',
      refresh: 'Reload',
      autoload: 'autoloadMaxTools is on: the remaining tools are already directly available, so the switches have no effect.',
    }

    const CLASSES = {
      root: 'dpt-root',
      header: 'dpt-header',
      title: 'dpt-title',
      description: 'dpt-description',
      error: 'dpt-error',
      help: 'dpt-help',
      section: 'dpt-section',
      sectionHeading: 'dpt-section-heading',
      sectionToggle: 'dpt-section-toggle',
      sectionTitle: 'dpt-section-title',
      sectionBody: 'dpt-section-body',
      caret: 'dpt-caret',
      sourceTitle: 'dpt-source-title',
      group: 'dpt-group',
      groupTitle: 'dpt-group-title',
      groupToggle: 'dpt-group-toggle',
      groupCaret: 'dpt-group-caret',
      groupBody: 'dpt-group-body',
      groupLabel: 'dpt-group-label',
      groupCount: 'dpt-group-count',
      list: 'dpt-list',
      row: 'dpt-row',
      rowText: 'dpt-row-text',
      rowName: 'dpt-row-name',
      rowMeta: 'dpt-row-meta',
      chip: 'dpt-chip',
      saved: 'dpt-saved',
      retry: 'dpt-retry',
      footnote: 'dpt-footnote',
    }

    const CSS = `
    .dpt-root{display:grid;gap:12px;color:var(--dsw-alias-label-primary,inherit);font-size:13px;line-height:20px}
    .dpt-header{display:grid;gap:2px}
    .dpt-title{margin:0;font-size:14px;font-weight:600;line-height:22px}
    .dpt-description{margin:0;color:var(--dsw-alias-label-secondary,inherit)}
    .dpt-help{margin:0;color:var(--dsw-alias-label-caption,inherit);font-size:12px;line-height:18px}
    .dpt-error{margin:0;color:var(--dsw-alias-state-error-primary,#d63e3e)}
    .dpt-saved{margin:0;color:var(--dsw-alias-state-success-primary,#2a8f5b);font-size:12px;line-height:18px}
    .dpt-section{display:grid;gap:8px}
    .dpt-section-heading{margin:0}
    .dpt-section-toggle{display:flex;align-items:center;gap:6px;width:100%;padding:0;border:0;background:0 0;color:inherit;font:inherit;font-size:12px;font-weight:600;line-height:18px;text-align:left;cursor:pointer}
    .dpt-section-toggle:hover{color:var(--dsw-alias-label-primary,inherit)}
    .dpt-section-toggle:hover .dpt-section-title{color:var(--dsw-alias-label-primary,inherit)}
    .dpt-section-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px;border-radius:4px}
    .dpt-section-title{margin:0;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,inherit)}
    .dpt-caret{flex:0 0 auto;width:0;height:0;border-left:5px solid currentColor;border-top:4px solid transparent;border-bottom:4px solid transparent;transform:rotate(90deg);transition:transform .12s ease}
    .dpt-section-toggle[aria-expanded=false] .dpt-caret{transform:rotate(0)}
    .dpt-section-body{display:grid;gap:8px}
    .dpt-source-title{margin:2px 0 0;font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--dsw-alias-label-caption,inherit)}
    .dpt-group{display:grid;gap:6px}
    .dpt-group-title{display:flex;align-items:center;gap:6px;margin:0;font-size:12px;font-weight:500;line-height:18px;color:var(--dsw-alias-label-secondary,inherit)}
    .dpt-group-toggle{display:flex;align-items:center;gap:6px;width:100%;padding:0;border:0;background:0 0;color:inherit;font:inherit;text-align:left;cursor:pointer}
    .dpt-group-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px;border-radius:4px}
    .dpt-group-caret{flex:0 0 auto;width:0;height:0;border-left:4px solid currentColor;border-top:3px solid transparent;border-bottom:3px solid transparent;transform:rotate(90deg);transition:transform .12s ease}
    .dpt-group-toggle[aria-expanded=false] .dpt-group-caret{transform:rotate(0)}
    .dpt-group-body{display:grid;gap:6px}
    .dpt-group-label{overflow-wrap:anywhere}
    .dpt-group-count{flex:0 0 auto;min-width:16px;text-align:right;color:var(--dsw-alias-label-caption,inherit);font-weight:400}
    .dpt-list{display:grid;gap:0;margin:0;padding:0;list-style:none;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.25));border-radius:16px;overflow:hidden}
    .dpt-row{display:flex;align-items:center;gap:12px;padding:10px 12px;border-top:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.25))}
    .dpt-row:first-child{border-top:0}
    .dpt-row-text{display:grid;gap:2px;min-width:0;flex:1 1 auto}
    .dpt-row-name{display:flex;align-items:center;gap:6px;font-weight:500;overflow-wrap:anywhere}
    .dpt-row-meta{color:var(--dsw-alias-label-caption,inherit);font-size:12px;line-height:18px;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden}
    .dpt-chip{display:inline-flex;align-items:center;flex:0 0 auto;height:18px;padding:0 6px;border-radius:9px;font-size:11px;font-weight:400;line-height:16px;color:var(--dsw-alias-label-secondary,inherit);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12))}
    .dpt-switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:10px;background:var(--dsw-alias-border-l3,rgba(127,127,127,.4));cursor:pointer}
    .dpt-switch[aria-checked=true]{background:var(--dsw-alias-brand-primary,#4d6bfe)}
    .dpt-switch:disabled{cursor:default;opacity:.5}
    .dpt-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}
    .dpt-switch-thumb{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-primary-foreground,#fff);transition:transform .12s ease}
    .dpt-switch[aria-checked=true] .dpt-switch-thumb{transform:translate(16px)}
    .dpt-retry{justify-self:start;display:inline-flex;align-items:center;height:28px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.3));border-radius:8px;color:var(--dsw-alias-label-primary,inherit);background:0 0;font:inherit;font-size:12px;cursor:pointer}
    .dpt-retry:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
    .dpt-footnote{margin:0;color:var(--dsw-alias-label-caption,inherit);font-size:12px;line-height:18px}
    `

    /** Mirror of the Host wildcard matcher in `src/config/patterns.ts`. */
    function wildcard(pattern) {
      const escaped = String(pattern).replace(/[|\\{}()[\]^$+?.]/g, '\\$&')
      return new RegExp(`^${escaped.replaceAll('*', '.*')}$`, 'i')
    }

    function matches(name, patterns) {
      return patterns.some(pattern => wildcard(pattern).test(name))
    }

    /** The names the page currently shows as on or off, from its live list. */
    function surfaceNames(tools, patterns, autoload) {
      const set = new Set()
      for (const tool of tools) {
        if (tool.fixed || autoload === true || matches(tool.name, patterns)) set.add(tool.name)
      }
      return set
    }

    function messageOf(problem) {
      if (problem !== null && typeof problem === 'object' && typeof problem.message === 'string' && problem.message !== '') return problem.message
      return String(problem)
    }

    /**
     * Rewrite the visibility patterns for one toggle while keeping the ones the
     * user never contradicted. A pattern survives only if every tool it covers
     * stays enabled; otherwise the remaining matches become exact names.
     */
    function nextPatterns(tools, patterns, autoload, name, enabled) {
      const currently = surfaceNames(tools, patterns, autoload)
      if (enabled) currently.add(name)
      else currently.delete(name)
      const kept = []
      for (const pattern of patterns) {
        const covered = tools.filter(tool => !tool.fixed && matches(tool.name, [pattern]))
        if (covered.every(tool => currently.has(tool.name))) kept.push(pattern)
      }
      for (const tool of tools) {
        if (tool.fixed || !currently.has(tool.name)) continue
        if (matches(tool.name, kept)) continue
        kept.push(tool.name)
      }
      return kept
    }

    function withTimeout(promise, ms) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`request timed out after ${ms}ms`)), ms)
        promise.then(
          (value) => { clearTimeout(timer); resolve(value) },
          (problem) => { clearTimeout(timer); reject(problem) },
        )
      })
    }

    function sameList(left, right) {
      return left.length === right.length && left.every((value, index) => value === right[index])
    }

    async function callRemote(ctx, method, args) {
      const connection = ctx.connection
      const rpc = connection === undefined || connection === null ? undefined : connection.rpc
      if (rpc === undefined || rpc === null || typeof rpc.call !== 'function') throw new Error('connection unavailable')
      const answer = await withTimeout(rpc.call('/api', `${REMOTE}/${method}`, { args }), 15000)
      if (!answer || answer.ok !== true) throw new Error(answer && answer.error && answer.error.message ? answer.error.message : 'request failed')
      return answer.value
    }

    async function loadTools(ctx) {
      const catalog = await callRemote(ctx, 'catalog', {})
      if (!catalog || !Array.isArray(catalog.tools) || !Array.isArray(catalog.patterns)) throw new Error('unexpected catalog response')
      return catalog
    }

    function mountStyles() {
      if (typeof document === 'undefined') return () => {}
      if (document.querySelector(`style[data-plugin-css="${STYLE_ID}"]`) !== null) return () => {}
      const tag = document.createElement('style')
      tag.dataset.plugin = 'dsh-progressive-tools'
      tag.dataset.pluginCss = STYLE_ID
      tag.textContent = CSS
      document.head.append(tag)
      return () => tag.remove()
    }

    /**
     * Group the pending tool list for the management page.
     *
     * The catalog reports only a name and a description, so classification is
     * name-based: DSH's own tools map to a function, known plugin families map to
     * a display label, and an unknown plugin keeps its name prefix as its family.
     * Exact DSH names win over the plugin rules because a plugin may shadow a
     * built-in tool with a shared prefix (for example `web_search` under `web_`).
     */

    const BUILTIN_EXACT = {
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

    const BUILTIN_PREFIXES = [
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

    const BUILTIN_ORDER = ['files', 'terminal', 'web', 'tasks', 'agents', 'sessions', 'workflow', 'ui', 'tools']

    const BUILTIN_LABELS = {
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

    const PLUGIN_RULES = [
      { id: 'ide', prefixes: ['ide_'] },
      { id: 'task-board', prefixes: ['task_board_'] },
      { id: 'web-search-extend', prefixes: ['web_'] },
      { id: 'ssh', prefixes: ['ssh_'] },
      { id: 'git-graph', prefixes: ['git_'] },
      { id: 'agent-loom', prefixes: ['loom_'] },
      { id: 'modsearch', prefixes: ['read_page', 'x_search'] },
      { id: 'mcp', prefixes: ['mcp_', 'mcp__'] },
    ]

    const PLUGIN_LABELS = {
      ide: 'IDE Bridge',
      'task-board': 'Task Board',
      'web-search-extend': 'Web Search Extend',
      ssh: 'SSH',
      'git-graph': 'Git Graph',
      'agent-loom': 'Agent Loom',
      modsearch: 'Web & X Search',
      mcp: 'MCP',
    }

    const PLUGIN_LABEL_KEYS = {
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

    function hasOwn(object, key) {
      return Object.prototype.hasOwnProperty.call(object, key)
    }

    function builtinGroupOf(name) {
      if (hasOwn(BUILTIN_EXACT, name)) return BUILTIN_EXACT[name]
      for (const [prefix, group] of BUILTIN_PREFIXES) {
        if (name.startsWith(prefix)) return group
      }
      return null
    }

    function pluginFamily(name) {
      const parts = name.split('_').filter(part => part !== '')
      if (parts.length < 2) return ''
      if (GENERIC_PREFIXES.has(parts[0])) return `${parts[0]}_${parts[1]}`
      return parts[0]
    }

    function prettify(prefix) {
      return prefix
        .split('_')
        .filter(part => part !== '')
        .map(part => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    }

    function pluginGroupOf(name) {
      for (const rule of PLUGIN_RULES) {
        if (rule.prefixes.some(prefix => name.startsWith(prefix))) {
          return { id: rule.id, label: PLUGIN_LABELS[rule.id] ?? prettify(rule.id), labelKey: PLUGIN_LABEL_KEYS[rule.id] ?? null }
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

    function push(map, id, label, labelKey, tool) {
      const group = map.get(id) ?? { id, label, labelKey, tools: [] }
      group.tools.push(tool)
      map.set(id, group)
    }

    /**
     * Split pending tools into the two visible families.
     * @param tools - pending entries in display order.
     * @returns Built-in function groups in a fixed order and plugin groups sorted by label.
     */
    function classifyTools(tools) {
      const builtin = new Map()
      const plugins = new Map()
      for (const tool of tools) {
        const builtinGroup = builtinGroupOf(tool.name)
        if (builtinGroup !== null) {
          push(builtin, builtinGroup, null, null, tool)
          continue
        }
        const plugin = pluginGroupOf(tool.name)
        push(plugins, plugin.id, plugin.label, plugin.labelKey, tool)
      }
      const builtinGroups = BUILTIN_ORDER
        .filter(id => builtin.has(id))
        .map(id => ({ id, labelKey: BUILTIN_LABELS[id], tools: builtin.get(id).tools }))
      const pluginGroups = [...plugins.values()].sort((left, right) => {
        if (left.label === null) return 1
        if (right.label === null) return -1
        return left.label.localeCompare(right.label)
      })
      return { builtin: builtinGroups, plugins: pluginGroups }
    }

    function ToolSection({ id, title, expanded, toggleLabel, onToggle, body }) {
      return h('section', { className: CLASSES.section },
        h('h4', { className: CLASSES.sectionHeading },
          h('button', {
            'type': 'button',
            'className': CLASSES.sectionToggle,
            'aria-expanded': expanded,
            ...expanded ? { 'aria-controls': id } : {},
            'aria-label': toggleLabel,
            'onClick': onToggle,
          },
            h('span', { className: CLASSES.caret, 'aria-hidden': true }),
            h('span', { className: CLASSES.sectionTitle }, title))),
        expanded ? h('div', { id, className: CLASSES.sectionBody }, body) : null)
    }

    function ToolGroup({ id, title, count, expanded, toggleLabel, onToggle, rows }) {
      return h('section', { className: CLASSES.group },
        h('h6', { className: CLASSES.groupTitle },
          h('button', {
            'type': 'button',
            'className': CLASSES.groupToggle,
            'aria-expanded': expanded,
            ...expanded ? { 'aria-controls': id } : {},
            'aria-label': toggleLabel,
            'onClick': onToggle,
          },
            h('span', { className: CLASSES.groupCaret, 'aria-hidden': true }),
            h('span', { className: CLASSES.groupLabel }, title),
            h('span', { className: CLASSES.groupCount }, ` (${String(count)})`))),
        expanded ? h('div', { id, className: CLASSES.groupBody }, rows) : null)
    }

    function ToolSwitch({ checked, disabled, label, hint, onChange }) {
      return h('button', {
        'type': 'button',
        'role': 'switch',
        'aria-checked': checked,
        'aria-label': label,
        'className': 'dpt-switch',
        'disabled': disabled,
        'title': hint,
        'onClick': () => onChange(!checked),
      }, h('span', { className: 'dpt-switch-thumb' }))
    }

    function ToolRow({ tool, enabled, busy, t, onToggle, autoload }) {
      const description = typeof tool.description === 'string' ? tool.description : ''
      return h('li', { className: CLASSES.row },
        h('span', { className: CLASSES.rowText },
          h('span', { className: CLASSES.rowName },
            tool.name,
            tool.fixed ? h('span', { className: CLASSES.chip }, t('fixed')) : null),
          description === '' ? null : h('span', { className: CLASSES.rowMeta, title: description }, description)),
        h(ToolSwitch, {
          checked: enabled,
          disabled: busy || tool.fixed || autoload === true,
          hint: tool.fixed ? t('fixedHint') : undefined,
          label: t('toggleLabel', { name: tool.name }),
          onChange: next => onToggle(tool, next),
        }))
    }

    /**
     * Poll the Host surface until one write is observed or the deadline passes.
     * A config write may still race the answer, so the reloaded Host state — not
     * the promise — decides whether the write landed.
     */
    async function pollSave(options) {
      const { alive, loadCatalog, saveTools, updated, onCatalog, onPatterns } = options
      let outcome = null
      Promise.resolve()
        .then(() => saveTools(updated))
        .then((result) => { outcome = { ok: true, result } }, (problem) => { outcome = { ok: false, problem } })
      const deadline = Date.now() + 12000
      for (;;) {
        if (!alive.current) return { settled: false }
        if (outcome !== null && outcome.ok) {
          const result = outcome.result
          if (result && Array.isArray(result.patterns)) onPatterns(result.patterns)
          return { settled: true, saved: true }
        }
        let current = null
        try { current = await loadCatalog() } catch {}
        if (!alive.current) return { settled: false }
        if (current !== null) {
          onCatalog(current)
          if (sameList(current.patterns, updated)) return { settled: true, saved: true }
          if (outcome !== null) {
            if (outcome.ok) {
              const result = outcome.result
              if (result && Array.isArray(result.patterns)) onPatterns(result.patterns)
              return { settled: true, saved: true }
            }
            return { settled: true, saved: false, outcome }
          }
        }
        if (Date.now() >= deadline) return { settled: true, saved: false, outcome }
        await new Promise(resolve => setTimeout(resolve, 250))
      }
    }

    function ConfigurationPage(props) {
      const { view, loadCatalog, saveTools, t } = props
      const [patterns, setPatterns] = useState(null)
      const [catalog, setCatalog] = useState(null)
      const [failure, setFailure] = useState('')
      const [busy, setBusy] = useState(false)
      const [status, setStatus] = useState('idle')
      const [loading, setLoading] = useState(true)
      const [attempt, setAttempt] = useState(0)
      const [expanded, setExpanded] = useState({ enabled: true, pending: true })
      const [expandedGroups, setExpandedGroups] = useState({})
      const alive = useRef(true)
      const touched = useRef(false)

      useEffect(() => {
        alive.current = true
        return () => { alive.current = false }
      }, [])

      useEffect(() => {
        if (status !== 'saved') return
        const timer = setTimeout(() => { if (alive.current) setStatus('idle') }, 2500)
        return () => clearTimeout(timer)
      }, [status])

      useEffect(() => {
        let cancelled = false
        setLoading(true)
        loadCatalog()
          .then((next) => {
            if (cancelled) return
            setCatalog(next)
            setFailure('')
            if (!touched.current) setPatterns([...next.patterns])
          })
          .catch((problem) => {
            if (!cancelled) setFailure(t('unavailable', { reason: messageOf(problem) }))
          })
          .finally(() => {
            if (!cancelled) setLoading(false)
          })
        return () => { cancelled = true }
      }, [loadCatalog, attempt])

      const effective = useMemo(() => patterns ?? [], [patterns])
      const visible = useMemo(() => {
        if (catalog === null) return new Set()
        // Once the page has a pattern list, it is the authority: the catalog's
        // per-tool flags are a load-time snapshot and go stale after a save.
        if (patterns === null) {
          return new Set(catalog.tools.filter(tool => tool.fixed || tool.enabled).map(tool => tool.name))
        }
        return surfaceNames(catalog.tools, patterns, catalog.autoload === true)
      }, [catalog, patterns])
      const byFixedThenName = (left, right) =>
        Number(right.fixed) - Number(left.fixed) || left.name.localeCompare(right.name)
      const active = catalog === null ? [] : catalog.tools.filter(tool => visible.has(tool.name)).sort(byFixedThenName)
      const pending = catalog === null ? [] : catalog.tools.filter(tool => !visible.has(tool.name)).sort(byFixedThenName)
      const pendingGroups = catalog === null ? { builtin: [], plugins: [] } : classifyTools(pending)

      function toggleSection(section) {
        setExpanded(current => ({ ...current, [section]: !current[section] }))
      }

      function toggleGroup(group) {
        setExpandedGroups(current => ({ ...current, [group]: !current[group] }))
      }

      function groupProps(key, id, title, group) {
        return {
          id,
          title,
          count: group.tools.length,
          expanded: expandedGroups[key] === true,
          toggleLabel: expandedGroups[key] === true
            ? t('collapseSection', { section: title })
            : t('expandSection', { section: title }),
          onToggle: () => toggleGroup(key),
          rows: renderRows(group.tools),
        }
      }

      async function toggle(tool, next) {
        if (busy || catalog === null || patterns === null) return
        const updated = nextPatterns(catalog.tools, effective, catalog.autoload === true, tool.name, next)
        const previous = effective
        touched.current = true
        setPatterns(updated)
        setBusy(true)
        setStatus('saving')
        setFailure('')
        const result = await pollSave({
          alive,
          loadCatalog,
          saveTools,
          updated,
          onCatalog: setCatalog,
          onPatterns: setPatterns,
        })
        if (!result.settled) return
        if (result.saved) setStatus('saved')
        else {
          setPatterns(previous)
          setStatus('idle')
          setFailure(result.outcome !== null && !result.outcome.ok
            ? messageOf(result.outcome.problem)
            : t('timeout', { seconds: '12' }))
        }
        setBusy(false)
      }

      if (view === 'summary') return h('p', { className: CLASSES.description }, t('summary'))

      function renderRows(entries) {
        return h('ul', { className: CLASSES.list }, entries.map(tool => h(ToolRow, {
          key: tool.name,
          tool,
          t,
          busy,
          autoload: catalog.autoload === true,
          enabled: visible.has(tool.name),
          onToggle: toggle,
        })))
      }

      const enabledBody = active.length === 0
        ? h('p', { className: CLASSES.help }, t('emptyEnabled'))
        : renderRows(active)
      const enabledTitle = t('enabled', { count: String(active.length) })
      const pendingTitle = t('pending', { count: String(pending.length) })
      const pendingBody = pending.length === 0
        ? h('p', { className: CLASSES.help }, t('emptyPending'))
        : h(React.Fragment, null,
          pendingGroups.builtin.length === 0 ? null : h(React.Fragment, null,
            h('h5', { className: CLASSES.sourceTitle }, t('builtinTools')),
            pendingGroups.builtin.map((group) => {
              const title = t(group.labelKey)
              const key = `builtin:${group.id}`
              return h(ToolGroup, {
                key,
                ...groupProps(key, `dpt-group-${group.id}`, title, group),
              })
            })),
          pendingGroups.plugins.length === 0 ? null : h(React.Fragment, null,
            h('h5', { className: CLASSES.sourceTitle }, t('pluginTools')),
            pendingGroups.plugins.map((group) => {
              const title = group.labelKey !== null
                ? t(group.labelKey)
                : group.label === null ? t('groupOther') : group.label
              const key = `plugin:${group.id}`
              return h(ToolGroup, {
                key,
                ...groupProps(key, `dpt-group-plugin-${group.id}`, title, group),
              })
            })))

      return h('section', { className: CLASSES.root },
        h('header', { className: CLASSES.header },
          h('h3', { className: CLASSES.title }, t('title')),
          h('p', { className: CLASSES.description }, t('description')),
          catalog !== null && catalog.autoload === true
            ? h('p', { className: CLASSES.help, role: 'status' }, t('autoload'))
            : null),
        status === 'saving' ? h('p', { className: CLASSES.help, role: 'status' }, t('saving')) : null,
        status === 'saved' ? h('p', { className: CLASSES.saved, role: 'status' }, t('saved')) : null,
        failure === '' ? null : h(React.Fragment, null,
          h('p', { className: CLASSES.error, role: 'alert' }, failure),
          h('button', {
            type: 'button',
            className: CLASSES.retry,
            onClick: () => {
              setFailure('')
              setAttempt(value => value + 1)
            },
          }, t('refresh'))),
        catalog !== null ? null : (loading
          ? h('p', { className: CLASSES.help, role: 'status' }, t('loading'))
          : h('button', {
            type: 'button',
            className: CLASSES.retry,
            onClick: () => {
              setFailure('')
              setAttempt(value => value + 1)
            },
          }, t('retry'))),
        catalog === null ? null : h(React.Fragment, null,
          h(ToolSection, {
            id: 'dpt-enabled-tools',
            title: enabledTitle,
            expanded: expanded.enabled,
            toggleLabel: expanded.enabled ? t('collapseSection', { section: enabledTitle }) : t('expandSection', { section: enabledTitle }),
            onToggle: () => toggleSection('enabled'),
            body: enabledBody,
          }),
          h(ToolSection, {
            id: 'dpt-pending-tools',
            title: pendingTitle,
            expanded: expanded.pending,
            toggleLabel: expanded.pending ? t('collapseSection', { section: pendingTitle }) : t('expandSection', { section: pendingTitle }),
            onToggle: () => toggleSection('pending'),
            body: pendingBody,
          })),
        catalog !== null ? h('p', { className: CLASSES.footnote }, t('total', { count: String(catalog.tools.length) })) : null)
    }

    const inject = ['slots', 'locale', 'connection']

    function apply(ctx) {
      ctx.effect(mountStyles)
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-progressive-tools: dictionaries')
      const t = ctx.locale.bind(NS)
      const loadCatalog = () => loadTools(ctx)
      const saveTools = patterns => callRemote(ctx, 'setVisible', { patterns })
      ctx.slots.inject(SLOT, () => ctx.slots.register({
        name: SLOT,
        key: PACKAGE,
        locale: NS,
        inject: () => ({ loadCatalog, saveTools, t }),
      }, ConfigurationPage))
    }

    return { inject, apply }
  },
})

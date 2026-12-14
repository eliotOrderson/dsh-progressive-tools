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

const TOOL_STATES = [
  ['enabled', 'stateEnabled'],
  ['pending', 'statePending'],
  ['disabled', 'stateDisabled'],
]

function ToolStateControl({ name, state, disabled, label, hint, t, onChange }) {
  const current = TOOL_STATES.findIndex(([value]) => value === state)
  function onKeyDown(event) {
    let offset
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') offset = 1
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') offset = -1
    else if (event.key === 'Home') offset = -current
    else if (event.key === 'End') offset = TOOL_STATES.length - 1 - current
    else return
    event.preventDefault()
    const index = (current + offset + TOOL_STATES.length) % TOOL_STATES.length
    const [value] = TOOL_STATES[index]
    if (value !== state) onChange(value)
    const target = event.currentTarget?.parentElement?.querySelector?.(`[data-state="${value}"]`)
    target?.focus?.()
  }
  return h('div', {
    className: 'dpt-states',
    role: 'radiogroup',
    'aria-label': label,
    'data-tool': name,
    title: hint,
  }, TOOL_STATES.map(([value, key]) => h('button', {
    key: value,
    type: 'button',
    role: 'radio',
    'aria-checked': state === value,
    'aria-label': `${label}: ${t(key)}`,
    className: 'dpt-state',
    'data-state': value,
    tabIndex: state === value ? 0 : -1,
    disabled,
    onClick: () => { if (state !== value) onChange(value) },
    onKeyDown,
  }, t(key))))
}

function fixedLabel(tool, t) {
  if (tool.fixedReason === 'plugin') return t('fixedPlugin')
  if (tool.fixedReason === 'agent-scope') return t('fixedAgentScope')
  return t('fixed')
}

function fixedHint(tool, t) {
  if (tool.fixedReason === 'plugin') return t('fixedPluginHint')
  if (tool.fixedReason === 'agent-scope') return t('fixedAgentScopeHint')
  return t('fixedHint')
}

function ToolRow({ tool, state, busy, t, onState, autoload }) {
  const description = typeof tool.description === 'string' ? tool.description : ''
  return h('li', { className: CLASSES.row },
    h('span', { className: CLASSES.rowText },
      h('span', { className: CLASSES.rowName },
        tool.name,
        tool.fixed ? h('span', { className: CLASSES.chip }, fixedLabel(tool, t)) : null),
      description === '' ? null : h('span', { className: CLASSES.rowMeta, title: description }, description)),
    h(ToolStateControl, {
      name: tool.name,
      state,
      disabled: busy || tool.fixed || autoload === true,
      label: t('stateLabel', { name: tool.name }),
      hint: tool.fixed ? fixedHint(tool, t) : t('disableHint'),
      t,
      onChange: next => onState(tool, next),
    }))
}

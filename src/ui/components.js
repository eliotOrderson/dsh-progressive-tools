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

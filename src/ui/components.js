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

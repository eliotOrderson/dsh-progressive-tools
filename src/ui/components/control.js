import { h } from '../bootstrap.js'

const TOOL_STATES = [
  ['enabled', 'stateEnabled'],
  ['pending', 'statePending'],
  ['disabled', 'stateDisabled'],
]

export function ToolStateControl({ name, state, disabled, label, hint, t, onChange }) {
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

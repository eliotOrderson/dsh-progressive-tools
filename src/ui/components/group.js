import { h } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'

export function ToolGroup({ id, title, count, expanded, toggleLabel, onToggle, rows }) {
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

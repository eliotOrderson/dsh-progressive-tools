import { h } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'
import { ChevronIcon } from './icons.js'

export function ToolGroup({ id, title, count, expanded, toggleLabel, onToggle, rows, locked = false }) {
  return h('section', { className: CLASSES.group },
    h('h6', { className: CLASSES.groupTitle },
      h('button', {
        'type': 'button',
        'className': CLASSES.groupToggle,
        'aria-expanded': expanded,
        ...expanded ? { 'aria-controls': id } : {},
        'aria-label': toggleLabel,
        ...locked ? { 'disabled': true } : {},
        'onClick': onToggle,
      },
        h(ChevronIcon, { className: CLASSES.groupCaret }),
        h('span', { className: CLASSES.groupLabel }, title),
        ' ',
        h('span', { className: CLASSES.groupCount }, String(count)))),
    expanded ? h('div', { id, className: CLASSES.groupBody }, rows) : null)
}

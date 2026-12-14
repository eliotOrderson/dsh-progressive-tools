import { h } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'

export function ToolSection({ id, title, expanded, toggleLabel, onToggle, body }) {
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

import { h } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'
import { ChevronIcon } from './icons.js'

export function ToolSection({
  id,
  label,
  count,
  tone,
  expanded,
  toggleLabel,
  onToggle,
  body,
  headingLevel = 4,
  locked = false,
}) {
  return h('section', {
    className: CLASSES.section,
    ...tone === undefined ? {} : { 'data-tone': tone },
  },
    h(`h${headingLevel}`, { className: CLASSES.sectionHeading },
      h('button', {
        'type': 'button',
        'className': CLASSES.sectionToggle,
        'aria-expanded': expanded,
        ...expanded ? { 'aria-controls': id } : {},
        'aria-label': toggleLabel,
        ...locked ? { 'disabled': true } : {},
        'onClick': onToggle,
      },
        h(ChevronIcon, { className: CLASSES.caret }),
        h('span', { className: CLASSES.sectionTitle }, label),
        ' ',
        h('span', { className: CLASSES.sectionCount }, String(count)))),
    expanded ? h('div', { id, className: CLASSES.sectionBody }, body) : null)
}

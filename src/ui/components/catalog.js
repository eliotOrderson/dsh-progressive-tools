import { h } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'
import { CatalogIcon, ChevronIcon } from './icons.js'

export function ToolCatalog({
  id,
  label,
  description,
  count,
  unitLabel,
  segments,
  expanded,
  toggleLabel,
  onToggle,
  body,
  locked = false,
}) {
  const descriptionId = `${id}-description`
  const ruler = segments.filter(value => value > 0).map((value, groupIndex) => h('span', {
    key: groupIndex,
    className: CLASSES.catalogRulerGroup,
    style: { flexGrow: value },
  }, Array.from({ length: value }, (_, tickIndex) => h('i', {
    key: tickIndex,
    className: CLASSES.catalogRulerTick,
  }))))

  return h('section', { className: CLASSES.catalog },
    h('h4', { className: CLASSES.catalogHeading },
      h('button', {
        'type': 'button',
        'className': CLASSES.catalogToggle,
        'aria-expanded': expanded,
        ...expanded ? { 'aria-controls': id } : {},
        'aria-label': toggleLabel,
        'aria-describedby': descriptionId,
        ...locked ? { 'disabled': true } : {},
        'onClick': onToggle,
      },
        h('span', { className: CLASSES.catalogMark, 'aria-hidden': true },
          h(CatalogIcon, { size: 18 })),
        h('span', { className: CLASSES.catalogCopy },
          h('span', { className: CLASSES.catalogTitle }, label),
          h('span', { id: descriptionId, className: CLASSES.catalogDescription }, description)),
        h('span', { className: CLASSES.catalogCount },
          h('span', { className: CLASSES.catalogNumber }, String(count)),
          h('span', { className: CLASSES.catalogUnit }, unitLabel)),
        h('span', { className: CLASSES.catalogChevron, 'aria-hidden': true },
          h(ChevronIcon)),
        h('span', { className: CLASSES.catalogRuler, 'aria-hidden': true }, ruler))),
    expanded ? h('div', { id, className: CLASSES.catalogBody }, body) : null)
}
